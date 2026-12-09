import { Router } from "express";
import { z } from "zod";
import prisma from "../prismaClient.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { checkRolePermission } from "../middleware/checkRolePermission.js";

const router = Router();

// ─── helpers ────────────────────────────────────────────────────────────────

/** Count working days between two inclusive dates (Mon–Sat, skip Sundays). */
function countWorkingDays(start, end) {
  let count = 0;
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  const last = new Date(end);
  last.setHours(0, 0, 0, 0);
  while (cur <= last) {
    if (cur.getDay() !== 0) count++; // skip Sunday
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}

function getIndiaDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

async function validatePreviousAbsence(employeeId, startDate, endDate) {
  const todayKey = getIndiaDateKey();
  if (startDate >= todayKey) return null;

  const attendance = await prisma.attendance.findMany({
    where: {
      employeeId,
      date: {
        gte: new Date(`${startDate}T00:00:00+05:30`),
        lte: new Date(`${endDate}T23:59:59.999+05:30`),
      },
    },
    select: { date: true, status: true },
  });
  const attendanceByDate = new Map();
  for (const record of attendance) {
    const dateKey = getIndiaDateKey(record.date);
    const records = attendanceByDate.get(dateKey) || [];
    records.push(record);
    attendanceByDate.set(dateKey, records);
  }

  const current = new Date(`${startDate}T12:00:00.000Z`);
  const last = new Date(`${endDate}T12:00:00.000Z`);
  while (current <= last) {
    const dateKey = current.toISOString().slice(0, 10);
    if (current.getUTCDay() !== 0 && dateKey < todayKey) {
      const records = attendanceByDate.get(dateKey) || [];
      const conflictingRecord = records.find((record) =>
        ["PRESENT", "PENDING_APPROVAL"].includes(record.status)
      );
      if (conflictingRecord) {
        return `Cannot record leave: employee has ${conflictingRecord.status} attendance on ${dateKey}.`;
      }
      if (records.length > 0 && !records.some((record) => record.status === "ABSENT")) {
        return `Cannot record previous leave: employee has no Absent attendance on ${dateKey}.`;
      }
    }
    current.setUTCDate(current.getUTCDate() + 1);
  }

  return null;
}

/** Ensure a LeaveBalance row exists for employee+leaveType+year, return it. */
function getAcademicYear(date = new Date()) {
  const y = date.getFullYear();
  const m = date.getMonth();
  return m >= 3 ? y : y - 1;
}

async function ensureBalance(employeeId, leaveTypeId, year, leaveType) {
  let balance = await prisma.leaveBalance.findUnique({
    where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId, year } },
  });
  if (!balance) {
    balance = await prisma.leaveBalance.create({
      data: {
        employeeId,
        leaveTypeId,
        year,
        allocated: leaveType.daysPerYear,
        used: 0,
      },
    });
  }
  return balance;
}

/** Ensure a profile exists for a user (including ADMIN users) */
async function ensureUserProfile(user) {
  if (!user?.id) return null;
  let profile = await prisma.employeeProfile.findUnique({
    where: { userId: user.id },
  });
  if (!profile && user.role === "ADMIN") {
    profile = await prisma.employeeProfile.create({
      data: {
        userId: user.id,
        employeeCode: "ADMIN",
        jobTitle: "Administrator",
        onboardingStatus: "APPROVED",
      },
    });
  }
  return profile;
}

/** Create or update Attendance records to ON_LEAVE for approved leave request dates */
async function syncLeaveAttendanceRecords(employeeId, startDate, endDate, leaveTypeName) {
  try {
    const cur = new Date(startDate);
    cur.setHours(0, 0, 0, 0);
    const last = new Date(endDate);
    last.setHours(0, 0, 0, 0);

    while (cur <= last) {
      const startOfDay = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), 0, 0, 0);
      const endOfDay = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), 23, 59, 59);

      const existing = await prisma.attendance.findFirst({
        where: {
          employeeId,
          date: { gte: startOfDay, lte: endOfDay },
        },
      });

      const noteText = `Approved leave: ${leaveTypeName || "Leave"}`;

      if (existing) {
        if (existing.status !== "PRESENT") {
          await prisma.attendance.update({
            where: { id: existing.id },
            data: {
              status: "ON_LEAVE",
              note: noteText,
            },
          });
        }
      } else {
        await prisma.attendance.create({
          data: {
            employeeId,
            date: startOfDay,
            status: "ON_LEAVE",
            note: noteText,
          },
        });
      }
      cur.setDate(cur.getDate() + 1);
    }
  } catch (err) {
    console.error("syncLeaveAttendanceRecords error:", err);
  }
}

// ─── EMPLOYEE ROUTES ────────────────────────────────────────────────────────


// GET /api/leave/types  – active leave types (readable by employee and admin)
router.get("/types", requireAuth, async (_req, res) => {
  try {
    const leaveTypes = await prisma.leaveType.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
    });
    res.json({ leaveTypes });
  } catch (err) {
    console.error("Employee list leave types error:", err);
    res.status(500).json({ message: "Failed to load leave types." });
  }
});

// GET /api/leave/balances  – current year balances for logged-in employee
router.get("/balances", requireAuth, async (req, res) => {
  try {
    const profile = await ensureUserProfile(req.user);
    if (!profile) return res.status(404).json({ message: "Employee profile not found." });

    const parsedYear = Number.parseInt(String(req.query.year ?? ""), 10);
    const year = Number.isInteger(parsedYear) ? parsedYear : getAcademicYear(new Date());
    const leaveTypes = await prisma.leaveType.findMany({ where: { isActive: true } });

    // Upsert balances for every active leave type so they always appear
    const balances = await Promise.all(
      leaveTypes.map(async (lt) => {
        const bal = await ensureBalance(profile.id, lt.id, year, lt);
        return {
          leaveTypeId: lt.id,
          leaveTypeName: lt.name,
          leaveTypeCode: lt.code,
          isPaid: lt.isPaid,
          minAdvanceNoticeDays: lt.minAdvanceNoticeDays ?? 0,
          maxConsecutiveDays: lt.maxConsecutiveDays ?? null,
          allocated: bal.allocated,
          used: bal.used,
          remaining: Math.max(0, bal.allocated - bal.used),
          year,
        };
      })
    );

    res.json({ balances });
  } catch (err) {
    console.error("Get balances error:", err);
    res.status(500).json({ message: "Failed to load balances." });
  }
});

// GET /api/leave/my  – leave history for logged-in employee
router.get("/my", requireAuth, async (req, res) => {
  try {
    const profile = await ensureUserProfile(req.user);
    if (!profile) return res.status(404).json({ message: "Employee profile not found." });

    const parsedYear = Number.parseInt(String(req.query.year ?? ""), 10);
    const where = { employeeId: profile.id };
    if (Number.isInteger(parsedYear)) {
      where.startDate = {
        gte: new Date(`${parsedYear}-04-01T00:00:00.000Z`),
        lte: new Date(`${parsedYear + 1}-03-31T23:59:59.999Z`),
      };
    }

    const requests = await prisma.leaveRequest.findMany({
      where,
      include: {
        leaveType: true,
        employee: {
          include: {
            user: {
              select: {
                fullName: true,
                email: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({ requests });
  } catch (err) {
    console.error("Get my leave error:", err);
    res.status(500).json({ message: "Failed to load leave history." });
  }
});

// POST /api/leave/apply  – employee applies for leave
const applySchema = z.object({
  leaveTypeId: z.string().min(1, "Leave type is required."),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid start date."),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid end date."),
  reason: z.string().trim().max(500).optional(),
});

router.post("/apply", requireAuth, checkRolePermission(["requests-apply-leave", "requests", "leave"]), async (req, res) => {
  const parsed = applySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0].message });
  }
  const { leaveTypeId, startDate, endDate, reason } = parsed.data;

  const start = new Date(startDate);
  const end = new Date(endDate);
  if (end < start) {
    return res.status(400).json({ message: "End date must be on or after start date." });
  }

  try {
    const profile = await ensureUserProfile(req.user);
    if (!profile) return res.status(404).json({ message: "Employee profile not found." });

    const isAdminUser = req.user && req.user.role === "ADMIN";

    if (!isAdminUser && profile.onboardingStatus !== "APPROVED") {
      return res.status(403).json({ message: "Complete onboarding before applying for leave." });
    }

    const leaveType = await prisma.leaveType.findUnique({ where: { id: leaveTypeId } });
    if (!leaveType || !leaveType.isActive) {
      return res.status(404).json({ message: "Leave type not found or inactive." });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const advanceDays = leaveType.minAdvanceNoticeDays ?? 0;
    if (!isAdminUser && start < today) {
      return res.status(400).json({
        message: "Previous-date leave requests can only be submitted by Admin.",
      });
    }
    if (!isAdminUser && advanceDays > 0) {
      const minAllowedStart = new Date(today);
      minAllowedStart.setDate(minAllowedStart.getDate() + advanceDays);
      if (start < minAllowedStart) {
        return res.status(400).json({
          message: `Leave applications for "${leaveType.name}" must be submitted at least ${advanceDays} day(s) before the start date.`,
        });
      }
    }

    const totalDays = countWorkingDays(start, end);
    if (totalDays === 0) {
      return res.status(400).json({ message: "No working days in the selected date range." });
    }

    const absenceError = await validatePreviousAbsence(profile.id, startDate, endDate);
    if (absenceError) {
      return res.status(400).json({ message: absenceError });
    }

    // ── Max consecutive days rule ─────────────────────────────
    if (!isAdminUser && leaveType.maxConsecutiveDays && leaveType.maxConsecutiveDays > 0) {
      if (totalDays > leaveType.maxConsecutiveDays) {
        return res.status(400).json({
          message: `You cannot take more than ${leaveType.maxConsecutiveDays} consecutive day(s) for ${leaveType.name}.`,
        });
      }
    }

    const year = getAcademicYear(start);
    const balance = await ensureBalance(profile.id, leaveTypeId, year, leaveType);
    const remaining = balance.allocated - balance.used;

    if (!isAdminUser && totalDays > remaining) {
      return res.status(400).json({
        message: `Insufficient balance. You have ${remaining} day(s) remaining for ${leaveType.name}.`,
      });
    }

    // Check for overlapping pending/approved leave
    const overlap = await prisma.leaveRequest.findFirst({
      where: {
        employeeId: profile.id,
        status: { in: ["PENDING", "APPROVED"] },
        startDate: { lte: end },
        endDate: { gte: start },
      },
    });
    if (overlap) {
      return res.status(409).json({ message: "You already have a leave request overlapping these dates." });
    }

    // Emergency / no-approval leave → auto-approve and deduct balance immediately
    const isEmergencyLeave = leaveType.code === "EML";
    const isAutoApproved = isAdminUser || isEmergencyLeave || leaveType.requiresApproval === false;

    const request = await prisma.leaveRequest.create({
      data: {
        employeeId: profile.id,
        leaveTypeId,
        startDate: start,
        endDate: end,
        totalDays,
        reason: reason || null,
        status: isAutoApproved ? "APPROVED" : "PENDING",
        ...(isAutoApproved && {
          reviewNote: isAdminUser
            ? "Auto-approved (Admin leave does not require approval)."
            : isEmergencyLeave
            ? "Auto-approved EML leave (emergency leave does not require approval)."
            : null,
          reviewedAt: new Date(),
          ...(isAdminUser && { reviewedById: req.user.id }),
        }),
      },
      include: { leaveType: true },
    });

    // Deduct balance right away for auto-approved leave
    if (isAutoApproved) {
      await prisma.leaveBalance.update({
        where: { id: balance.id },
        data: { used: { increment: totalDays } },
      });
      await syncLeaveAttendanceRecords(profile.id, start, end, leaveType.name);
    }

    res.status(201).json({ request, autoApproved: isAutoApproved });
  } catch (err) {
    console.error("Apply leave error:", err);
    res.status(500).json({ message: "Failed to apply for leave." });
  }
});

// POST /api/leave/:id/cancel  – employee cancels their own pending request
router.post("/:id/cancel", requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const profile = await prisma.employeeProfile.findUnique({
      where: { userId: req.user.id },
    });
    if (!profile) return res.status(404).json({ message: "Employee profile not found." });

    const request = await prisma.leaveRequest.findUnique({ where: { id } });
    if (!request || request.employeeId !== profile.id) {
      return res.status(404).json({ message: "Leave request not found." });
    }
    if (request.status !== "PENDING") {
      return res.status(400).json({ message: "Only pending requests can be cancelled." });
    }

    await prisma.leaveRequest.update({
      where: { id },
      data: { status: "CANCELLED" },
    });

    res.json({ message: "Leave request cancelled." });
  } catch (err) {
    console.error("Cancel leave error:", err);
    res.status(500).json({ message: "Failed to cancel leave request." });
  }
});

// ─── ADMIN ROUTES ────────────────────────────────────────────────────────────

// GET /api/leave/admin/history – leave requests for one employee and leave type
router.get("/admin/history", requireAuth, checkRolePermission(["leave-policy-types", "approvals-leave", "approvals", "requests"]), async (req, res) => {
  try {
    const employeeId = String(req.query.employeeId || "");
    const employeeCode = String(req.query.employeeCode || "");
    const leaveTypeId = String(req.query.leaveTypeId || "");

    if ((!employeeId && !employeeCode) || !leaveTypeId) {
      return res.status(400).json({ message: "Employee and leave type are required." });
    }

    const employee = await prisma.employeeProfile.findFirst({
      where: employeeId ? { id: employeeId } : { employeeCode },
      select: { id: true },
    });

    if (!employee) {
      return res.status(404).json({ message: "Employee not found." });
    }

    const requests = await prisma.leaveRequest.findMany({
      where: { employeeId: employee.id, leaveTypeId },
      select: {
        id: true,
        createdAt: true,
        startDate: true,
        endDate: true,
        totalDays: true,
        status: true,
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({ requests });
  } catch (err) {
    console.error("Get employee leave history error:", err);
    res.status(500).json({ message: "Failed to load leave history." });
  }
});

// GET /api/leave/admin/all  – all leave requests with employee info
router.get("/admin/all", requireAuth, checkRolePermission(["approvals-leave", "approvals", "requests"]), async (req, res) => {
  try {
    const { status } = req.query;
    const where = {};
    if (status && ["PENDING", "APPROVED", "REJECTED", "CANCELLED"].includes(status)) {
      where.status = status;
    }

    const requests = await prisma.leaveRequest.findMany({
      where,
      include: {
        leaveType: true,
        employee: {
          include: { user: { select: { fullName: true, email: true } } },
        },
        reviewedBy: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({ requests });
  } catch (err) {
    console.error("Admin list leave error:", err);
    res.status(500).json({ message: "Failed to load leave requests." });
  }
});

// POST /api/leave/admin/:id/approve
router.post("/admin/:id/approve", requireAuth, checkRolePermission(["approvals-leave", "approvals"]), async (req, res) => {
  const { id } = req.params;
  const { note } = req.body;

  try {
    const request = await prisma.leaveRequest.findUnique({ where: { id } });
    if (!request) return res.status(404).json({ message: "Leave request not found." });
    if (request.status !== "PENDING") {
      return res.status(400).json({ message: "Only pending requests can be approved." });
    }

    const year = getAcademicYear(new Date(request.startDate));
    const balance = await prisma.leaveBalance.findUnique({
      where: {
        employeeId_leaveTypeId_year: {
          employeeId: request.employeeId,
          leaveTypeId: request.leaveTypeId,
          year,
        },
      },
    });

    await prisma.$transaction([
      prisma.leaveRequest.update({
        where: { id },
        data: {
          status: "APPROVED",
          reviewNote: note || null,
          reviewedById: req.user.id,
          reviewedAt: new Date(),
        },
      }),
      // Deduct from balance
      ...(balance
        ? [
            prisma.leaveBalance.update({
              where: { id: balance.id },
              data: { used: { increment: request.totalDays } },
            }),
          ]
        : []),
    ]);

    const leaveType = await prisma.leaveType.findUnique({ where: { id: request.leaveTypeId } });
    await syncLeaveAttendanceRecords(request.employeeId, request.startDate, request.endDate, leaveType?.name);

    res.json({ message: "Leave request approved." });
  } catch (err) {
    console.error("Approve leave error:", err);
    res.status(500).json({ message: "Failed to approve leave request." });
  }
});

// POST /api/leave/admin/:id/reject
router.post("/admin/:id/reject", requireAuth, checkRolePermission(["approvals-leave", "approvals"]), async (req, res) => {
  const { id } = req.params;
  const { note } = req.body;

  try {
    const request = await prisma.leaveRequest.findUnique({ where: { id } });
    if (!request) return res.status(404).json({ message: "Leave request not found." });
    if (request.status !== "PENDING") {
      return res.status(400).json({ message: "Only pending requests can be rejected." });
    }

    await prisma.leaveRequest.update({
      where: { id },
      data: {
        status: "REJECTED",
        reviewNote: note || null,
        reviewedById: req.user.id,
        reviewedAt: new Date(),
      },
    });

    res.json({ message: "Leave request rejected." });
  } catch (err) {
    console.error("Reject leave error:", err);
    res.status(500).json({ message: "Failed to reject leave request." });
  }
});

// GET /api/leave/admin/employee-balances  – all employees' leave balances grouped by active leave types
router.get("/admin/employee-balances", requireAuth, checkRolePermission(["leave-policy-types", "approvals-leave", "approvals", "requests"]), async (req, res) => {
  try {
    const currentAcademicYear = getAcademicYear(new Date());
    const parsedYear = Number.parseInt(String(req.query.year ?? ""), 10);
    const year = Number.isInteger(parsedYear) ? parsedYear : currentAcademicYear;

    const [leaveTypes, profiles, distinctYears] = await Promise.all([
      prisma.leaveType.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
      prisma.employeeProfile.findMany({
        include: {
          user: { select: { fullName: true, email: true, role: true, isActive: true } },
          department: { select: { name: true } },
          leaveBalances: { where: { year } },
        },
      }),
      prisma.leaveBalance.findMany({
        distinct: ["year"],
        select: { year: true },
        orderBy: { year: "desc" },
      }),
    ]);

    const yearSet = new Set([
      currentAcademicYear - 1,
      currentAcademicYear,
      currentAcademicYear + 1,
      year,
      ...distinctYears.map((d) => d.year),
    ]);
    const availableYears = Array.from(yearSet).sort((a, b) => b - a);

    const employees = profiles
      .filter((p) => p.user?.isActive !== false)
      .sort((a, b) => (a.user?.fullName || "").localeCompare(b.user?.fullName || ""))
      .map((p) => {
      const balances = leaveTypes.map((lt) => {
        const bal = p.leaveBalances.find((b) => b.leaveTypeId === lt.id);
        const allocated = bal ? bal.allocated : lt.daysPerYear;
        const used = bal ? bal.used : 0;
        return {
          leaveTypeId: lt.id,
          leaveTypeCode: lt.code,
          leaveTypeName: lt.name,
          allocated,
          used,
          remaining: Math.max(0, allocated - used),
        };
      });

      return {
        id: p.id,
        employeeId: p.employeeCode,
        name: p.user?.fullName || "Unknown",
        email: p.user?.email || "",
        department: p.department?.name || "",
        designation: p.jobTitle || "",
        balances,
      };
    });

    res.json({
      year,
      availableYears,
      leaveTypes: leaveTypes.map((lt) => ({
        id: lt.id,
        name: lt.name,
        code: lt.code,
        daysPerYear: lt.daysPerYear,
        isPaid: lt.isPaid,
      })),
      employees,
    });
  } catch (err) {
    console.error("Get all employee balances error:", err);
    res.status(500).json({ message: err.message || "Failed to load employee leave balances." });
  }
});

// POST /api/leave/admin/apply-for-employee – Admin submits a previous/current leave for any team member (auto-approved)
router.post("/admin/apply-for-employee", requireAuth, checkRolePermission(["leave-policy-types", "approvals-leave", "approvals", "requests"]), async (req, res) => {
  try {
    const { employeeId, leaveTypeId, startDate, endDate, reason } = req.body || {};
    if (!employeeId || !leaveTypeId || !startDate || !endDate) {
      return res.status(400).json({ message: "Employee, leave type, start date, and end date are required." });
    }

    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!datePattern.test(startDate) || !datePattern.test(endDate)) {
      return res.status(400).json({ message: "Invalid start or end date." });
    }
    const start = new Date(`${startDate}T00:00:00.000Z`);
    const end = new Date(`${endDate}T00:00:00.000Z`);
    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      start.toISOString().slice(0, 10) !== startDate ||
      end.toISOString().slice(0, 10) !== endDate ||
      end < start
    ) {
      return res.status(400).json({ message: "Invalid start or end date." });
    }

    const employee = await prisma.employeeProfile.findUnique({
      where: { id: String(employeeId) },
      select: { id: true },
    });
    if (!employee) return res.status(404).json({ message: "Employee not found." });

    const leaveType = await prisma.leaveType.findUnique({ where: { id: String(leaveTypeId) } });
    if (!leaveType || !leaveType.isActive) {
      return res.status(404).json({ message: "Leave type not found or inactive." });
    }

    const totalDays = countWorkingDays(start, end);
    if (totalDays === 0) {
      return res.status(400).json({ message: "No working days in the selected date range." });
    }

    if (leaveType.maxConsecutiveDays > 0 && totalDays > leaveType.maxConsecutiveDays) {
      return res.status(400).json({
        message: `This leave type allows a maximum of ${leaveType.maxConsecutiveDays} consecutive day(s).`,
      });
    }

    const year = getAcademicYear(start);
    const balance = await ensureBalance(employee.id, leaveType.id, year, leaveType);
    const remaining = balance.allocated - balance.used;
    if (totalDays > remaining) {
      return res.status(400).json({
        message: `Insufficient balance. The employee has ${Math.max(0, remaining)} day(s) remaining for ${leaveType.name}.`,
      });
    }

    const overlap = await prisma.leaveRequest.findFirst({
      where: {
        employeeId: employee.id,
        status: { in: ["PENDING", "APPROVED"] },
        startDate: { lte: end },
        endDate: { gte: start },
      },
    });
    if (overlap) {
      return res.status(400).json({
        message: "The employee already has a pending or approved leave request overlapping these dates.",
      });
    }

    const absenceError = await validatePreviousAbsence(employee.id, startDate, endDate);
    if (absenceError) {
      return res.status(400).json({ message: absenceError });
    }

    const [created] = await prisma.$transaction([
      prisma.leaveRequest.create({
        data: {
          employeeId: employee.id,
          leaveTypeId: leaveType.id,
          startDate: start,
          endDate: end,
          totalDays,
          reason: String(reason || "").trim() || "Added by Admin",
          status: "APPROVED",
          reviewedById: req.user.id,
          reviewNote: null,
          reviewedAt: new Date(),
        },
      }),
      prisma.leaveBalance.update({
        where: { id: balance.id },
        data: { used: { increment: totalDays } },
      }),
    ]);

    await syncLeaveAttendanceRecords(employee.id, start, end, leaveType.name);

    res.status(201).json({
      message: `Leave (${totalDays} day(s)) recorded and approved.`,
      request: created,
    });
  } catch (err) {
    console.error("Admin apply-for-employee error:", err);
    res.status(500).json({ message: err.message || "Failed to record team leave." });
  }
});

export default router;
