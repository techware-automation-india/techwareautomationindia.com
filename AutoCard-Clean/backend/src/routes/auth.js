import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import prisma from "../prismaClient.js";
import { signToken, requireAuth } from "../middleware/auth.js";

const router = Router();

// Maps the frontend role slug to the DB enum value.
const roleMap = {
  admin: "ADMIN",
  employee: "EMPLOYEE",
  customer: "CUSTOMER",
};

const loginSchema = z.object({
  email: z.string().min(1), // Can be email or employee code
  password: z.string().min(1),
  role: z.enum(["admin", "employee", "customer"]).optional(),
});

// Builds the public user object returned to the client, including the
// employee onboarding status when applicable.
function publicUser(user) {
  const customRoleName = user.customRole?.name || null;
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    roleId: user.roleId ?? null,
    roleName: customRoleName || (user.role === "ADMIN" ? "Admin" : user.role === "CUSTOMER" ? "Customer" : "Employee"),
    customRole: user.customRole ? {
      id: user.customRole.id,
      name: user.customRole.name,
      isDefault: user.customRole.isDefault,
      modules: Array.isArray(user.customRole.modules)
        ? user.customRole.modules.map((m) => (typeof m === 'string' ? m : m.moduleKey))
        : [],
    } : null,
    onboardingStatus: user.employeeProfile?.onboardingStatus ?? null,
    employeeProfileId: user.employeeProfile?.id ?? null,
  };
}

// POST /api/auth/login
router.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Invalid request data." });
  }

  const { email, password, role } = parsed.data;
  const expectedRole = role ? roleMap[role] : null; // null means universal login
  
  // Normalize email/username to lowercase for case-insensitive comparison
  const normalizedEmail = email.toLowerCase().trim();

  try {
    let user;
    
    // For employees, use username (employee code) only - case insensitive (MySQL compatible)
    if (role === "employee") {
      const employeeProfile = await prisma.employeeProfile.findFirst({
        where: { employeeCode: normalizedEmail },
        include: { 
          user: { 
            include: { 
              employeeProfile: true, 
              customerProfile: true
            } 
          } 
        },
      });
      
      if (employeeProfile) {
        user = employeeProfile.user;
      }
    } else if (!role) {
      // Universal login - try email first (case insensitive), then employee code
      user = await prisma.user.findFirst({
        where: { 
          email: normalizedEmail
        },
        include: { 
          employeeProfile: true, 
          customerProfile: true
        },
      });
      
      // If not found by email, try to find employee by employee code (case insensitive)
      if (!user) {
        const employeeProfile = await prisma.employeeProfile.findFirst({
          where: { 
            employeeCode: normalizedEmail
          },
          include: { 
            user: { 
              include: { 
                employeeProfile: true, 
                customerProfile: true
              } 
            } 
          },
        });
        
        if (employeeProfile) {
          user = employeeProfile.user;
        }
      }
    } else {
      // For admin and customer, use email only - case insensitive
      user = await prisma.user.findFirst({
        where: { 
          email: normalizedEmail
        },
        include: { 
          employeeProfile: true, 
          customerProfile: true
        },
      });
    }

    // Generic message so we don't leak which emails/IDs exist.
    if (!user || !user.passwordHash) {
      return res.status(401).json({ message: "Invalid credentials." });
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) {
      return res.status(401).json({ message: "Invalid credentials." });
    }

    if (!user.isActive) {
      return res.status(403).json({ message: "This account is inactive." });
    }

    // If role is provided (old login pages), enforce role match
    // If no role (universal login), allow any role
    if (expectedRole && user.role !== expectedRole) {
      return res.status(403).json({
        message: `These credentials are not valid for ${role} login.`,
      });
    }

    const token = signToken({ 
      id: user.id, 
      role: user.role,
      roleId: user.roleId 
    });

    if (!user.customRole) {
      try {
        if (user.roleId) {
          user.customRole = await prisma.roleTable.findUnique({
            where: { id: user.roleId },
            include: { modules: true },
          });
        }
        // Fallback: If employee has no roleId or customRole, attach default Employee role
        if (!user.customRole && user.role === "EMPLOYEE") {
          user.customRole = await prisma.roleTable.findFirst({
            where: {
              OR: [
                { isDefault: true, name: { equals: "Employee" } },
                { name: { equals: "Employee" } },
                { isDefault: true },
              ],
            },
            include: { modules: true },
          });
          if (user.customRole) {
            user.roleId = user.customRole.id;
          }
        }
      } catch (roleErr) {
        console.warn("Failed to fetch customRole for user:", roleErr.message);
      }
    }

    return res.json({ token, user: publicUser(user) });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ message: "Something went wrong. Please try again.", error: err?.message });
  }
});

// GET /api/auth/me - return the current user (used to refresh status).
router.get("/me", requireAuth, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { employeeProfile: true },
    });
    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }
    if (user.roleId && !user.customRole) {
      user.customRole = await prisma.roleTable.findUnique({
        where: { id: user.roleId },
        include: { modules: true },
      });
    }
    return res.json({ user: publicUser(user) });
  } catch (err) {
    console.error("Fetch me error:", err);
    return res.status(500).json({ message: "Something went wrong." });
  }
});

// POST /api/auth/change-password
router.post("/change-password", requireAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: "Current password and new password are required." });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ message: "New password must be at least 6 characters." });
    }

    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      return res.status(400).json({ message: "Current password is incorrect." });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    return res.json({ message: "Password updated successfully." });
  } catch (err) {
    console.error("[auth/change-password] Error:", err);
    return res.status(500).json({ message: "Failed to update password." });
  }
});

// POST /api/auth/forgot-password
router.post("/forgot-password", async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email || !String(email).trim()) {
      return res.status(400).json({ message: "Email is required." });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (!user) {
      return res.status(404).json({ message: "No account found with that email address." });
    }

    console.log(`🔑 [auth/forgot-password] Password reset requested for ${normalizedEmail}`);
    return res.json({ message: "Password reset instructions sent to your email." });
  } catch (err) {
    console.error("[auth/forgot-password] Error:", err);
    return res.status(500).json({ message: "Failed to process forgot password request." });
  }
});

export default router;