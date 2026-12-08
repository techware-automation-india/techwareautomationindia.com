import prisma from "../prismaClient.js";

/**
 * Academic / Fiscal year helper (April 1 – March 31).
 * April (month index 3) through December -> current calendar year.
 * January through March -> previous calendar year.
 */
export function getAcademicYear(date = new Date()) {
  const y = date.getFullYear();
  const m = date.getMonth();
  return m >= 3 ? y : y - 1;
}

/**
 * Ensures LeaveBalance rows exist for all active employees and all active leave types
 * for the given academic year (April 1 – March 31).
 * Existing rows for that year are preserved (idempotent).
 */
export async function refreshAcademicYearLeaveBalances(targetYear = getAcademicYear(new Date())) {
  const [leaveTypes, profiles] = await Promise.all([
    prisma.leaveType.findMany({ where: { isActive: true } }),
    prisma.employeeProfile.findMany({
      where: { user: { isActive: true } },
      select: { id: true },
    }),
  ]);

  if (!leaveTypes.length || !profiles.length) {
    return { year: targetYear, created: 0 };
  }

  const existing = await prisma.leaveBalance.findMany({
    where: { year: targetYear },
    select: { employeeId: true, leaveTypeId: true },
  });

  const existingSet = new Set(existing.map((b) => `${b.employeeId}:${b.leaveTypeId}`));
  const toCreate = [];

  for (const profile of profiles) {
    for (const lt of leaveTypes) {
      const key = `${profile.id}:${lt.id}`;
      if (!existingSet.has(key)) {
        toCreate.push({
          employeeId: profile.id,
          leaveTypeId: lt.id,
          year: targetYear,
          allocated: lt.daysPerYear,
          used: 0,
        });
      }
    }
  }

  if (toCreate.length > 0) {
    await prisma.leaveBalance.createMany({
      data: toCreate,
      skipDuplicates: true,
    });
  }

  console.log(
    `📅 [academicYearScheduler] Academic year ${targetYear}-${String(targetYear + 1).slice(-2)} checked: ${toCreate.length} new leave balance(s) initialized.`
  );
  return { year: targetYear, created: toCreate.length };
}

/**
 * Starts the scheduler that refreshes leave balances on startup and
 * automatically triggers at 12:00 AM on April 1 every year.
 */
export function startAcademicYearScheduler() {
  let lastRefreshedYear = null;

  const runCheck = async () => {
    const currentYear = getAcademicYear(new Date());
    if (lastRefreshedYear !== currentYear) {
      try {
        await refreshAcademicYearLeaveBalances(currentYear);
        lastRefreshedYear = currentYear;
      } catch (err) {
        console.error("[academicYearScheduler] Refresh failed:", err);
      }
    }
  };

  // Run once on server startup
  runCheck();

  // Check every hour so April 1 12:00 AM is never missed even across 32-bit setTimeout limits
  const ONE_HOUR_MS = 60 * 60 * 1000;
  setInterval(runCheck, ONE_HOUR_MS);

  // Also schedule an exact check shortly after midnight every day
  const scheduleNextMidnight = () => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2, 0);
    const delay = Math.max(1000, nextMidnight.getTime() - now.getTime());
    setTimeout(async () => {
      await runCheck();
      scheduleNextMidnight();
    }, delay);
  };
  scheduleNextMidnight();
}
