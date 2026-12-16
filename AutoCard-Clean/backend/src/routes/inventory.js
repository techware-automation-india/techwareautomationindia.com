import { Router } from "express";
import { z } from "zod";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import prisma from "../prismaClient.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { checkRolePermission, checkRoleActionPermission } from "../middleware/checkRolePermission.js";
import { notifyShortagesOnRestock } from "./requests.js";

const router = Router();

// ═══════════════════════════════════════════════════════════════════════
// 1. FILE UPLOAD CONFIGURATION (Multer for Item Photos)
// ═══════════════════════════════════════════════════════════════════════
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/*
const alertSettingsPath = path.join(__dirname, "../../data/inventory-alert-settings.json");

const readAlertSettings = () => {
  try {
    if (fs.existsSync(alertSettingsPath)) {
      return JSON.parse(fs.readFileSync(alertSettingsPath, "utf8"));
    }
  } catch (e) {
    console.error("[inventory/alert-settings] Read error:", e);
  }
  return {
    adminEmails: [],
    employeeEmails: [],
    notifyOutOfStock: true,
    notifyLowStock: true,
    notifyShortageOrder: true,
  };
};
*/

/*
// GET /api/inventory/alert-settings
router.get("/alert-settings", requireAuth, requireRole("ADMIN"), async (_req, res) => {
  try {
    const dbSetting = await prisma.inventoryAlertSetting?.findUnique({ where: { id: "default" } });
    if (dbSetting) {
      return res.json({
        settings: {
          employeeEmails: Array.isArray(dbSetting.employeeEmails) ? dbSetting.employeeEmails : [],
          notifyOutOfStock: Boolean(dbSetting.notifyOutOfStock),
          notifyLowStock: Boolean(dbSetting.notifyLowStock),
          notifyShortageOrder: Boolean(dbSetting.notifyShortageOrder),
        },
      });
    }
  } catch {}
  return res.json({ settings: readAlertSettings() });
});

// PUT /api/inventory/alert-settings
router.put("/alert-settings", requireAuth, requireRole("ADMIN"), async (req, res) => {
  try {
    const {
      employeeEmails = [],
      notifyOutOfStock = true,
      notifyLowStock = true,
      notifyShortageOrder = true,
    } = req.body || {};

    const cleanEmails = (arr) =>
      Array.isArray(arr)
        ? [...new Set(arr.map((e) => String(e || "").trim().toLowerCase()).filter(Boolean))]
        : [];

    const settings = {
      adminEmails: [],
      employeeEmails: cleanEmails(employeeEmails),
      notifyOutOfStock: Boolean(notifyOutOfStock),
      notifyLowStock: Boolean(notifyLowStock),
      notifyShortageOrder: Boolean(notifyShortageOrder),
    };

    try {
      await prisma.inventoryAlertSetting?.upsert({
        where: { id: "default" },
        update: settings,
        create: { id: "default", ...settings },
      });
    } catch (dbErr) {
      console.warn("⚠️ InventoryAlertSetting DB upsert skipped:", dbErr.message);
    }

    fs.mkdirSync(path.dirname(alertSettingsPath), { recursive: true });
    fs.writeFileSync(alertSettingsPath, JSON.stringify(settings, null, 2));
    return res.json({ settings, message: "Alert settings saved." });
  } catch (err) {
    console.error("[PUT /api/inventory/alert-settings] Error:", err);
    return res.status(500).json({ message: "Failed to save alert settings." });
  }
});
*/
// Automatic Hostinger persistent uploads path or local uploads fallback
const hostingerSharedDir = "/home/u553274077/shared_uploads/inventory";
const localUploadDir = path.join(__dirname, "../../uploads/inventory");
const uploadDir = fs.existsSync("/home/u553274077/shared_uploads") 
  ? hostingerSharedDir 
  : localUploadDir;

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, `item-${uniqueSuffix}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB limit
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed."));
    }
  },
});

// Upload item photo endpoint
router.post("/upload", requireAuth, (req, res) => {
  upload.single("photo")(req, res, (uploadErr) => {
    if (uploadErr) {
      console.error("Multer upload error:", uploadErr);
      return res.status(400).json({ message: uploadErr.message || "File upload failed." });
    }
    try {
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded." });
      }
      // Ensure file is readable by the web server on Linux/Hostinger
      try {
        fs.chmodSync(req.file.path, 0o644);
      } catch (_) {}

      const photoUrl = `/uploads/inventory/${req.file.filename}`;
      res.json({ photoUrl, img: photoUrl, url: photoUrl, message: "Photo uploaded successfully." });
    } catch (err) {
      console.error("Upload failed:", err);
      res.status(500).json({ message: "Failed to upload photo." });
    }
  });
});

// GET /inventory/assigned-users — Get users who have access to inventory submodules
router.get("/assigned-users", requireAuth, async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        customRole: {
          select: {
            name: true,
            modules: {
              select: { moduleKey: true },
            },
          },
        },
      },
    });

    const inventoryInUsers = users
      .filter((u) => {
        if (u.role === "ADMIN") return true;
        const modKeys = u.customRole?.modules?.map((m) => m.moduleKey) || [];
        return modKeys.includes("inventory") || modKeys.includes("inventory-in");
      })
      .map((u) => ({
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        roleName: u.customRole?.name || u.role,
      }));

    const inventoryOutUsers = users
      .filter((u) => {
        if (u.role === "ADMIN") return true;
        const modKeys = u.customRole?.modules?.map((m) => m.moduleKey) || [];
        return modKeys.includes("inventory") || modKeys.includes("inventory-out");
      })
      .map((u) => ({
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        roleName: u.customRole?.name || u.role,
      }));

    res.json({
      inventoryInUsers,
      inventoryOutUsers,
    });
  } catch (err) {
    console.error("Failed to fetch assigned inventory users:", err);
    res.status(500).json({ message: "Failed to fetch assigned inventory users." });
  }
});

// GET /inventory/employee-permissions — List employees with their inventory submodule permissions
router.get("/employee-permissions", requireAuth, async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      where: { isActive: true },
      include: {
        customRole: {
          include: {
            modules: true,
          },
        },
        modulePermissions: true,
      },
      orderBy: { fullName: "asc" },
    });

    const inventorySubmodules = [
      { key: "inventory-in", label: "Inventory In" },
      { key: "inventory-out", label: "Inventory Out" },
      { key: "view-inventory", label: "View Stock" },
      { key: "inventory-alert", label: "Stock Alerts" },
      { key: "general-consumables", label: "Tools & Consumables" },
    ];

    const employees = users.map((u) => {
      const isAdmin = u.role === "ADMIN";
      const roleModules = (u.customRole?.modules || []).map((m) => m.moduleKey);
      const hasInventoryParent = roleModules.includes("inventory");

      // Build permissions per submodule
      const permissions = {};
      inventorySubmodules.forEach((sub) => {
        if (isAdmin) {
          permissions[sub.key] = { canView: true, canCreate: true, canEdit: true, canDelete: true };
        } else {
          const hasSub = hasInventoryParent || roleModules.includes(sub.key);
          const canView = hasSub || roleModules.includes(`${sub.key}:view`);
          const canCreate = roleModules.includes(`${sub.key}:create`);
          const canEdit = roleModules.includes(`${sub.key}:edit`);
          const canDelete = roleModules.includes(`${sub.key}:delete`);

          // Also check legacy modulePermissions if any
          const legacy = u.modulePermissions?.find((mp) => mp.moduleKey === sub.key);

          permissions[sub.key] = {
            canView: canView || Boolean(legacy?.canView),
            canCreate: canCreate || Boolean(legacy?.canCreate),
            canEdit: canEdit || Boolean(legacy?.canEdit),
            canDelete: canDelete || Boolean(legacy?.canDelete),
          };
        }
      });

      return {
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        role: u.role,
        roleId: u.roleId,
        roleName: u.customRole?.name || (isAdmin ? "Admin" : "Employee"),
        isAdmin,
        permissions,
      };
    });

    res.json({ employees, submodules: inventorySubmodules });
  } catch (err) {
    console.error("Failed to load inventory permissions:", err);
    res.status(500).json({ message: "Failed to load inventory permissions." });
  }
});

// PUT /inventory/employee-permissions/:userId — Update an employee's inventory permissions
router.put("/employee-permissions/:userId", requireAuth, requireRole("ADMIN"), async (req, res) => {
  try {
    const { userId } = req.params;
    const { permissions } = req.body; // e.g. { 'inventory-in': { canView, canCreate, canEdit, canDelete }, ... }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        customRole: {
          include: {
            modules: true,
          },
        },
      },
    });

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    if (user.role === "ADMIN") {
      return res.status(400).json({ message: "Admin users have full access by default." });
    }

    if (!permissions || typeof permissions !== "object") {
      return res.status(400).json({ message: "Invalid permissions object." });
    }

    // Determine target role for this user
    let targetRoleId = user.roleId;

    if (targetRoleId) {
      // Check if this role is shared by other users or is a default role
      const isDefault = user.customRole?.isDefault;
      const otherUsersCount = await prisma.user.count({
        where: {
          roleId: targetRoleId,
          id: { not: userId },
        },
      });

      // If it's a default role or shared with others, clone a private custom role for this employee
      if (isDefault || otherUsersCount > 0) {
        const empName = user.fullName || "Employee";
        const newRole = await prisma.roleTable.create({
          data: {
            name: `${empName}`,
            isDefault: false,
          },
        });
        targetRoleId = newRole.id;
        await prisma.user.update({
          where: { id: userId },
          data: { roleId: targetRoleId },
        });
      }
    } else {
      // If user had no role, create one
      const empName = user.fullName || "Employee";
      const newRole = await prisma.roleTable.create({
        data: {
          name: `${empName}`,
          isDefault: false,
        },
      });
      targetRoleId = newRole.id;
      await prisma.user.update({
        where: { id: userId },
        data: { roleId: targetRoleId },
      });
    }

    if (targetRoleId) {
      const existingModules = (user.customRole?.modules || []).map((m) => m.moduleKey);

      // Keep non-inventory modules
      const inventoryPrefixes = ["inventory", "inventory-in", "inventory-out", "view-inventory", "inventory-alert", "general-consumables"];
      let newModules = existingModules.filter((k) => !inventoryPrefixes.some((p) => k === p || k.startsWith(`${p}:`)));

      // Add inventory permissions
      let hasAnyInventoryAccess = false;
      Object.entries(permissions).forEach(([subKey, perms]) => {
        if (perms.canView) {
          newModules.push(subKey);
          newModules.push(`${subKey}:view`);
          hasAnyInventoryAccess = true;
        }
        if (perms.canCreate) {
          newModules.push(`${subKey}:create`);
          hasAnyInventoryAccess = true;
        }
        if (perms.canEdit) {
          newModules.push(`${subKey}:edit`);
          hasAnyInventoryAccess = true;
        }
        if (perms.canDelete) {
          newModules.push(`${subKey}:delete`);
          hasAnyInventoryAccess = true;
        }
      });

      if (hasAnyInventoryAccess && !newModules.includes("inventory")) {
        newModules.push("inventory");
      }

      // Sync roleModule records for this user's dedicated role
      await prisma.roleModule.deleteMany({
        where: { roleId: targetRoleId },
      });

      const uniqueModules = [...new Set(newModules)];
      await prisma.roleModule.createMany({
        data: uniqueModules.map((moduleKey) => ({
          roleId: targetRoleId,
          moduleKey,
        })),
      });
    }

    // Also sync to modulePermission table for direct user fallback
    for (const [subKey, perms] of Object.entries(permissions)) {
      await prisma.modulePermission.upsert({
        where: {
          userId_moduleKey: {
            userId,
            moduleKey: subKey,
          },
        },
        create: {
          userId,
          moduleKey: subKey,
          canView: Boolean(perms.canView),
          canCreate: Boolean(perms.canCreate),
          canEdit: Boolean(perms.canEdit),
          canDelete: Boolean(perms.canDelete),
        },
        update: {
          canView: Boolean(perms.canView),
          canCreate: Boolean(perms.canCreate),
          canEdit: Boolean(perms.canEdit),
          canDelete: Boolean(perms.canDelete),
        },
      });
    }

    res.json({ message: "Inventory permissions updated successfully." });
  } catch (err) {
    console.error("Failed to update inventory permissions:", err);
    res.status(500).json({ message: "Failed to update inventory permissions." });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// 2. UNITS MANAGEMENT (Dynamic Custom Units)
// ═══════════════════════════════════════════════════════════════════════
const DEFAULT_UNITS = ["Nos", "Pcs", "Kg", "Meter", "Liter", "Box", "Set", "Roll", "Packet"];

// GET /inventory/units — List all custom & standard units
router.get("/units", requireAuth, async (req, res) => {
  try {
    let units = await prisma.inventoryUnit.findMany({
      orderBy: { name: "asc" },
    });

    // Seed default units if empty
    if (units.length === 0) {
      await prisma.inventoryUnit.createMany({
        data: DEFAULT_UNITS.map((u) => ({ name: u })),
        skipDuplicates: true,
      });
      units = await prisma.inventoryUnit.findMany({
        orderBy: { name: "asc" },
      });
    }

    res.json({ units });
  } catch (err) {
    console.error("Failed to fetch units:", err);
    res.status(500).json({ message: "Failed to load units." });
  }
});

// POST /inventory/units — Add a new custom unit
router.post("/units", requireAuth, async (req, res) => {
  try {
    const { name } = req.body;
    if (!name || typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ message: "Unit name is required." });
    }
    const trimmed = name.trim();
    const existing = await prisma.inventoryUnit.findUnique({
      where: { name: trimmed },
    });
    if (existing) {
      return res.json({ unit: existing, message: "Unit already exists." });
    }
    const unit = await prisma.inventoryUnit.create({
      data: { name: trimmed },
    });
    res.status(201).json({ unit, message: "Unit created successfully." });
  } catch (err) {
    console.error("Failed to create unit:", err);
    res.status(500).json({ message: "Failed to create unit." });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// 3. CATEGORIES HIERARCHY (Up to 4 Levels)
// ═══════════════════════════════════════════════════════════════════════

// GET /inventory/categories — List categories with children count and items count
router.get("/categories", requireAuth, async (req, res) => {
  try {
    const { parentId, rootOnly } = req.query;

    let where = {};
    if (rootOnly === "true") {
      where = { parentId: null, level: 1 };
    } else if (parentId) {
      where = { parentId };
    }

    const categories = await prisma.inventoryCategory.findMany({
      where,
      include: {
        parent: {
          select: { id: true, name: true, code: true },
        },
        _count: {
          select: {
            children: true,
            items: true,
          },
        },
      },
      orderBy: [{ level: "asc" }, { name: "asc" }],
    });

    res.json({ categories });
  } catch (err) {
    console.error("Failed to fetch categories:", err);
    res.status(500).json({ message: "Failed to load categories." });
  }
});

// GET /inventory/categories/:id — Get category details with children & items
router.get("/categories/:id", requireAuth, async (req, res) => {
  try {
    const category = await prisma.inventoryCategory.findUnique({
      where: { id: req.params.id },
      include: {
        children: {
          include: {
            _count: { select: { children: true, items: true } },
          },
          orderBy: { name: "asc" },
        },
        items: {
          orderBy: { createdAt: "desc" },
        },
        parent: true,
      },
    });

    if (!category) {
      return res.status(404).json({ message: "Category not found." });
    }

    res.json({ category });
  } catch (err) {
    console.error("Failed to fetch category:", err);
    res.status(500).json({ message: "Failed to load category details." });
  }
});

// POST /inventory/categories — Create category (enforces max 4 levels)
router.post("/categories", requireAuth, checkRoleActionPermission("inventory-in", "create"), async (req, res) => {
  try {
    const { name, code, description, parentId } = req.body;
    if (!name || typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ message: "Category name is required." });
    }

    let level = 1;
    if (parentId) {
      const parent = await prisma.inventoryCategory.findUnique({
        where: { id: parentId },
      });
      if (!parent) {
        return res.status(404).json({ message: "Parent category not found." });
      }
      if (parent.level >= 4) {
        return res.status(400).json({
          message: "Maximum category depth of 4 levels reached. You cannot create a subcategory here.",
        });
      }
      level = parent.level + 1;
    }

    // Check code uniqueness if provided
    if (code && code.trim()) {
      const existingCode = await prisma.inventoryCategory.findUnique({
        where: { code: code.trim() },
      });
      if (existingCode) {
        return res.status(409).json({ message: `Category code "${code.trim()}" already exists.` });
      }
    }

    const category = await prisma.inventoryCategory.create({
      data: {
        name: name.trim(),
        code: code && code.trim() ? code.trim() : null,
        description: description ? description.trim() : null,
        level,
        parentId: parentId || null,
      },
    });

    res.status(201).json({ category, message: "Category created successfully." });
  } catch (err) {
    console.error("Failed to create category:", err);
    res.status(500).json({ message: "Failed to create category." });
  }
});

// PUT /inventory/categories/:id — Update category
router.put("/categories/:id", requireAuth, checkRoleActionPermission("inventory-in", "edit"), async (req, res) => {
  try {
    const { name, code, description } = req.body;
    const existing = await prisma.inventoryCategory.findUnique({
      where: { id: req.params.id },
    });
    if (!existing) {
      return res.status(404).json({ message: "Category not found." });
    }

    if (code && code.trim() && code.trim() !== existing.code) {
      const dup = await prisma.inventoryCategory.findUnique({
        where: { code: code.trim() },
      });
      if (dup) {
        return res.status(409).json({ message: `Category code "${code.trim()}" already exists.` });
      }
    }

    const category = await prisma.inventoryCategory.update({
      where: { id: req.params.id },
      data: {
        name: name !== undefined ? name.trim() : existing.name,
        code: code !== undefined ? (code && code.trim() ? code.trim() : null) : existing.code,
        description: description !== undefined ? (description ? description.trim() : null) : existing.description,
      },
    });

    res.json({ category, message: "Category updated successfully." });
  } catch (err) {
    console.error("Failed to update category:", err);
    res.status(500).json({ message: "Failed to update category." });
  }
});

// DELETE /inventory/categories/:id — Delete category (cascades subcategories)
router.delete("/categories/:id", requireAuth, checkRoleActionPermission("inventory-in", "delete"), async (req, res) => {
  try {
    const existing = await prisma.inventoryCategory.findUnique({
      where: { id: req.params.id },
    });
    if (!existing) {
      return res.status(404).json({ message: "Category not found." });
    }

    await prisma.inventoryCategory.delete({
      where: { id: req.params.id },
    });

    res.json({ message: "Category deleted successfully." });
  } catch (err) {
    console.error("Failed to delete category:", err);
    res.status(500).json({ message: "Failed to delete category." });
  }
});

// PUT /inventory/categories/:id/move — Move / relocate category to another parent or to root
router.put("/categories/:id/move", requireAuth, checkRoleActionPermission("inventory-in", "edit"), async (req, res) => {
  try {
    const { id } = req.params;
    const { targetParentId } = req.body;

    const category = await prisma.inventoryCategory.findUnique({
      where: { id },
    });

    if (!category) {
      return res.status(404).json({ message: "Category not found." });
    }

    // 1. Cannot move into itself
    if (targetParentId && targetParentId === id) {
      return res.status(400).json({ message: "Cannot move category into itself." });
    }

    // 2. Fetch all categories to check tree hierarchy and descendants
    const allCategories = await prisma.inventoryCategory.findMany();
    const childrenMap = new Map();
    allCategories.forEach((c) => {
      if (c.parentId) {
        if (!childrenMap.has(c.parentId)) childrenMap.set(c.parentId, []);
        childrenMap.get(c.parentId).push(c.id);
      }
    });

    // Helper: collect all descendants of category `id`
    const getDescendants = (catId) => {
      let result = [];
      const children = childrenMap.get(catId) || [];
      for (const childId of children) {
        result.push(childId);
        result = result.concat(getDescendants(childId));
      }
      return result;
    };

    const descendantIds = getDescendants(id);
    if (targetParentId && descendantIds.includes(targetParentId)) {
      return res.status(400).json({
        message: "Cannot move a category into one of its own subcategories.",
      });
    }

    // Helper: compute height of subtree rooted at `catId`
    const getSubtreeHeight = (catId) => {
      const children = childrenMap.get(catId) || [];
      if (children.length === 0) return 1;
      let maxChildHeight = 0;
      for (const childId of children) {
        maxChildHeight = Math.max(maxChildHeight, getSubtreeHeight(childId));
      }
      return 1 + maxChildHeight;
    };

    const subtreeHeight = getSubtreeHeight(id);

    let newLevel = 1;
    let targetParent = null;
    if (targetParentId) {
      targetParent = allCategories.find((c) => c.id === targetParentId);
      if (!targetParent) {
        return res.status(404).json({ message: "Destination parent category not found." });
      }

      newLevel = targetParent.level + 1;
      if (newLevel + subtreeHeight - 1 > 4) {
        return res.status(400).json({
          message: `Cannot move category here: Maximum depth limit of 4 levels would be exceeded (depth of ${newLevel + subtreeHeight - 1}).`,
        });
      }
    } else {
      // Moving to root level (Level 1)
      newLevel = 1;
    }

    const levelDelta = newLevel - category.level;

    // Recursive helper to update descendant levels in DB
    const updateDescendantLevels = async (parentId, currentParentLevel, tx) => {
      const children = await tx.inventoryCategory.findMany({
        where: { parentId },
      });
      for (const child of children) {
        const childNewLevel = currentParentLevel + 1;
        await tx.inventoryCategory.update({
          where: { id: child.id },
          data: { level: childNewLevel },
        });
        await updateDescendantLevels(child.id, childNewLevel, tx);
      }
    };

    const updatedCategory = await prisma.$transaction(async (tx) => {
      const updated = await tx.inventoryCategory.update({
        where: { id },
        data: {
          parentId: targetParentId || null,
          level: newLevel,
        },
        include: {
          parent: { select: { id: true, name: true, code: true, level: true } },
        },
      });

      if (levelDelta !== 0) {
        await updateDescendantLevels(id, newLevel, tx);
      }

      return updated;
    });

    res.json({
      category: updatedCategory,
      message: targetParentId
        ? `Category "${category.name}" moved under "${targetParent?.name || "Parent"}" as Level ${newLevel}.`
        : `Category "${category.name}" moved to Root Level (Level 1).`,
    });
  } catch (err) {
    console.error("Failed to move category:", err);
    res.status(500).json({ message: "Failed to move category." });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// 4. ITEMS MANAGEMENT (Directly at Any Level, Photo, Code, 5 Specs)
// ═══════════════════════════════════════════════════════════════════════

// GET /inventory/items — Query items by category or root level
router.get("/items", requireAuth, async (req, res) => {
  try {
    const { categoryId, rootOnly, search } = req.query;

    let where = {};
    if (rootOnly === "true") {
      where.categoryId = null;
    } else if (categoryId) {
      where.categoryId = categoryId;
    }

    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { name: { contains: q } },
        { code: { contains: q } },
        { sku: { contains: q } },
        { warehouse: { contains: q } },
        { location: { contains: q } },
        { description: { contains: q } },
        { companyName: { contains: q } },
        { vendorName: { contains: q } },
      ];
    }

    const items = await prisma.inventoryItem.findMany({
      where,
      include: {
        categoryRef: {
          include: {
            parent: {
              include: {
                parent: {
                  include: {
                    parent: true,
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({ items });
  } catch (err) {
    console.error("Failed to list items:", err);
    res.status(500).json({ 
      message: err.message || "Failed to load inventory items.", 
      error: err.toString(),
      code: err.code 
    });
  }
});

const recordStockHistory = async ({ itemId, previousStock, newStock, totalStock, action = "IN", note = null, performedBy = "Admin" }) => {
  try {
    if (prisma.inventoryStockHistory) {
      await prisma.inventoryStockHistory.create({
        data: { itemId, previousStock, newStock, totalStock, action, note, performedBy },
      });
    } else {
      await prisma.$executeRaw`INSERT INTO inventory_stock_history (id, itemId, previousStock, newStock, totalStock, action, note, performedBy, createdAt) VALUES (UUID(), ${itemId}, ${previousStock}, ${newStock}, ${totalStock}, ${action}, ${note}, ${performedBy}, NOW())`;
    }
  } catch (err) {
    console.warn("[recordStockHistory] warning:", err.message);
  }
};

// GET /inventory/items/:id/history — Get stock history for an item
router.get("/items/:id/history", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const item = await prisma.inventoryItem.findUnique({
      where: { id },
      select: { id: true, name: true, sku: true, unit: true, quantity: true, createdAt: true },
    });
    if (!item) {
      return res.status(404).json({ message: "Item not found" });
    }
    let history = [];
    try {
      if (prisma.inventoryStockHistory) {
        history = await prisma.inventoryStockHistory.findMany({
          where: { itemId: id },
          orderBy: { createdAt: "asc" },
        });
      } else {
        history = await prisma.$queryRaw`SELECT * FROM inventory_stock_history WHERE itemId = ${id} ORDER BY createdAt ASC`;
      }
    } catch (histErr) {
      console.warn("[GET /items/:id/history] fallback:", histErr.message);
    }
    return res.json({ item, history });
  } catch (err) {
    console.error("[GET /items/:id/history] Error:", err);
    return res.status(500).json({ message: "Failed to fetch item history." });
  }
});

// POST /inventory/items — Create item with specs and photo
router.post("/items", requireAuth, checkRoleActionPermission("inventory-in", "create"), async (req, res) => {
  try {
    const {
      name,
      code,
      sku,
      categoryId,
      photoUrl,
      img,
      specifications,
      quantity,
      unit,
      minStock,
      maxStock,
      location,
      warehouse,
      description,
      costPrice,
      sellingPrice,
      companyName,
      vendorName,
      date,
      createdByName,
    } = req.body;

    const resolvedPhoto = img || photoUrl || null;

    if (!name || typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ message: "Item name is required." });
    }

    if (/[^a-zA-Z0-9\s]/.test(name.trim())) {
      return res.status(400).json({
        message: "Special characters (.-,@# etc.) are not allowed in Item / Product Name.",
      });
    }

    const itemCode = (code || sku || "").trim();
    if (!itemCode) {
      return res.status(400).json({ message: "Item code is required." });
    }

    if (/[^a-zA-Z0-9\s.,]/.test(itemCode)) {
      return res.status(400).json({
        message: "Item Code / SKU can only contain letters, numbers, spaces, dots (.) and commas (,).",
      });
    }

    if (quantity !== undefined && (!Number.isFinite(Number(quantity)) || Number(quantity) < 0)) {
      return res.status(400).json({ message: "Quantity must be a valid number greater than or equal to zero." });
    }

    const dup = await prisma.inventoryItem.findFirst({
      where: {
        OR: [{ code: itemCode }, { sku: itemCode }],
      },
    });
    if (dup) {
      return res.status(409).json({ message: `Item Code / SKU "${itemCode}" already exists.` });
    }

    // Resolve author ID and User Name directly from authenticated user
    const authorId = req.user?.id || req.body.createdById || null;
    let authorName = (createdByName || "").trim();

    if (authorId) {
      const u = await prisma.user.findUnique({
        where: { id: authorId },
        select: { fullName: true, email: true },
      });
      // Prioritize the actual authenticated user's name from database
      if (u?.fullName || u?.email) {
        authorName = u.fullName || u.email;
      }
    }
    if (!authorName) {
      authorName = "Admin";
    }

    // Ensure specifications is valid JSON/array (No limitation on specifications count)
    let parsedSpecs = [];
    if (Array.isArray(specifications)) {
      parsedSpecs = specifications.filter((s) => s && s.key && s.key.trim());
    }

    const item = await prisma.inventoryItem.create({
      data: {
        name: name.trim(),
        code: itemCode || null,
        sku: itemCode || null,
        categoryId: categoryId || null,
        photoUrl: resolvedPhoto,
        img: resolvedPhoto,
        specifications: parsedSpecs,
        quantity: quantity !== undefined ? Number(quantity) : 0,
        unit: unit && unit.trim() ? unit.trim() : "Nos",
        minStock: minStock !== undefined && minStock !== "" ? Number(minStock) : 5,
        maxStock: maxStock !== undefined && maxStock !== "" ? Number(maxStock) : 100,
        location: location ? location.trim() : null,
        warehouse: warehouse ? warehouse.trim() : null,
        description: description ? description.trim() : null,
        costPrice: costPrice !== undefined && costPrice !== "" ? Number(costPrice) : null,
        sellingPrice: sellingPrice !== undefined && sellingPrice !== "" ? Number(sellingPrice) : null,
        companyName: companyName ? companyName.trim() : null,
        vendorName: vendorName ? vendorName.trim() : null,
        date: date ? new Date(date) : null,
        createdByName: authorName,
        createdById: authorId,
      },
      include: { categoryRef: true },
    });

    await recordStockHistory({
      itemId: item.id,
      previousStock: 0,
      newStock: Number(item.quantity) || 0,
      totalStock: Number(item.quantity) || 0,
      action: "IN",
      note: "Initial stock",
      performedBy: item.createdByName || "Admin",
    });

    if (item && item.quantity > 0) {
      try {
        notifyShortagesOnRestock(item);
      } catch (notifyErr) {
        console.warn("⚠️ notifyShortagesOnRestock error on create:", notifyErr);
      }
    }

    res.status(201).json({ item, message: "Inventory item created successfully." });
  } catch (err) {
    console.error("Failed to create item:", err);
    res.status(500).json({ message: "Failed to create item." });
  }
});

// PUT /inventory/items/:id — Update item
router.put("/items/:id", requireAuth, checkRoleActionPermission("inventory-in", "edit"), async (req, res) => {
  try {
    const existing = await prisma.inventoryItem.findUnique({
      where: { id: req.params.id },
    });
    if (!existing) {
      return res.status(404).json({ message: "Item not found." });
    }

    const {
      name,
      code,
      sku,
      categoryId,
      photoUrl,
      img,
      specifications,
      quantity,
      unit,
      minStock,
      maxStock,
      location,
      warehouse,
      description,
      costPrice,
      sellingPrice,
      companyName,
      vendorName,
      date,
      createdByName,
    } = req.body;

    const resolvedPhoto = img !== undefined ? img : photoUrl;

    if (quantity !== undefined && (!Number.isFinite(Number(quantity)) || Number(quantity) < 0)) {
      return res.status(400).json({ message: "Quantity must be a valid number greater than or equal to zero." });
    }

    if (name !== undefined) {
      if (!name || typeof name !== "string" || !name.trim()) {
        return res.status(400).json({ message: "Item name cannot be empty." });
      }
      if (/[^a-zA-Z0-9\s]/.test(name.trim())) {
        return res.status(400).json({
          message: "Special characters (.-,@# etc.) are not allowed in Item / Product Name.",
        });
      }
    }

    const itemCode = (code !== undefined ? code : sku !== undefined ? sku : existing.code || existing.sku || "").trim();
    if ((code !== undefined || sku !== undefined) && !itemCode) {
      return res.status(400).json({ message: "Item code cannot be empty." });
    }

    if (itemCode && /[^a-zA-Z0-9\s.,]/.test(itemCode)) {
      return res.status(400).json({
        message: "Item Code / SKU can only contain letters, numbers, spaces, dots (.) and commas (,).",
      });
    }

    if (itemCode && itemCode !== existing.code && itemCode !== existing.sku) {
      const dup = await prisma.inventoryItem.findFirst({
        where: {
          id: { not: req.params.id },
          OR: [{ code: itemCode }, { sku: itemCode }],
        },
      });
      if (dup) {
        return res.status(409).json({ message: `Item Code / SKU "${itemCode}" already exists.` });
      }
    }

    let parsedSpecs = existing.specifications;
    if (Array.isArray(specifications)) {
      parsedSpecs = specifications.filter((s) => s && s.key && s.key.trim());
    }

    // Resolve editor ID and Name from authenticated user
    const editorId = req.user?.id || null;
    let editorName = (createdByName || "").trim();
    if (editorId) {
      const u = await prisma.user.findUnique({
        where: { id: editorId },
        select: { fullName: true, email: true },
      });
      if (u?.fullName || u?.email) {
        editorName = u.fullName || u.email;
      }
    }
    if (!editorName) {
      editorName = "Admin";
    }

    const item = await prisma.inventoryItem.update({
      where: { id: req.params.id },
      data: {
        name: name !== undefined ? name.trim() : existing.name,
        code: itemCode || null,
        sku: itemCode || null,
        categoryId: categoryId !== undefined ? categoryId : existing.categoryId,
        photoUrl: resolvedPhoto !== undefined ? resolvedPhoto : existing.photoUrl,
        img: resolvedPhoto !== undefined ? resolvedPhoto : (existing.img || existing.photoUrl),
        specifications: parsedSpecs,
        quantity: quantity !== undefined ? Number(quantity) : existing.quantity,
        unit: unit !== undefined ? unit.trim() : existing.unit,
        minStock: minStock !== undefined && minStock !== "" ? Number(minStock) : existing.minStock,
        maxStock: maxStock !== undefined && maxStock !== "" ? Number(maxStock) : (existing.maxStock ?? 100),
        location: location !== undefined ? (location ? location.trim() : null) : existing.location,
        warehouse: warehouse !== undefined ? (warehouse ? warehouse.trim() : null) : existing.warehouse,
        description: description !== undefined ? (description ? description.trim() : null) : existing.description,
        costPrice: costPrice !== undefined ? (costPrice !== "" ? Number(costPrice) : null) : existing.costPrice,
        sellingPrice: sellingPrice !== undefined ? (sellingPrice !== "" ? Number(sellingPrice) : null) : existing.sellingPrice,
        companyName: companyName !== undefined ? (companyName ? companyName.trim() : null) : existing.companyName,
        vendorName: vendorName !== undefined ? (vendorName ? vendorName.trim() : null) : existing.vendorName,
        date: date !== undefined ? (date ? new Date(date) : null) : existing.date,
        createdByName: existing.createdByName || editorName,
        updatedById: editorId,
        updatedByName: editorName,
      },
      include: { categoryRef: true },
    });

    if (quantity !== undefined && Number(quantity) !== Number(existing.quantity)) {
      const prevQty = Number(existing.quantity) || 0;
      const nextQty = Number(item.quantity) || 0;
      const diff = nextQty - prevQty;
      await recordStockHistory({
        itemId: item.id,
        previousStock: prevQty,
        newStock: diff >= 0 ? diff : nextQty,
        totalStock: nextQty,
        action: diff >= 0 ? "IN" : "OUT",
        note: diff >= 0 ? "Stock added" : "Stock updated",
        performedBy: editorName,
      });
    }

    if (item && item.quantity > 0) {
      try {
        notifyShortagesOnRestock(item);
      } catch (notifyErr) {
        console.warn("⚠️ notifyShortagesOnRestock error on update:", notifyErr);
      }
    }

    res.json({ item, message: "Inventory item updated successfully." });
  } catch (err) {
    console.error("Failed to update item:", err);
    res.status(500).json({ message: "Failed to update item." });
  }
});

// PUT /inventory/items/:id/move — Move / relocate item to another category or to root
router.put("/items/:id/move", requireAuth, checkRoleActionPermission("inventory-in", "edit"), async (req, res) => {
  try {
    const { id } = req.params;
    const { targetCategoryId } = req.body;

    const existing = await prisma.inventoryItem.findUnique({
      where: { id },
      include: { categoryRef: true },
    });

    if (!existing) {
      return res.status(404).json({ message: "Item not found." });
    }

    let targetCategory = null;
    if (targetCategoryId) {
      targetCategory = await prisma.inventoryCategory.findUnique({
        where: { id: targetCategoryId },
      });
      if (!targetCategory) {
        return res.status(404).json({ message: "Destination category not found." });
      }
    }

    // Resolve editor ID and Name from authenticated user
    const editorId = req.user?.id || null;
    let editorName = "Admin";
    if (editorId) {
      const u = await prisma.user.findUnique({
        where: { id: editorId },
        select: { fullName: true, email: true },
      });
      if (u?.fullName || u?.email) {
        editorName = u.fullName || u.email;
      }
    }

    const updatedItem = await prisma.inventoryItem.update({
      where: { id },
      data: {
        categoryId: targetCategoryId || null,
        category: targetCategory?.name || null,
        updatedById: editorId,
        updatedByName: editorName,
      },
      include: {
        categoryRef: {
          include: {
            parent: {
              include: {
                parent: true,
              },
            },
          },
        },
      },
    });

    res.json({
      item: updatedItem,
      message: targetCategory
        ? `Item "${existing.name}" moved to "${targetCategory.name}".`
        : `Item "${existing.name}" moved to Root Level.`,
    });
  } catch (err) {
    console.error("Failed to move item:", err);
    res.status(500).json({ message: "Failed to move item." });
  }
});

// DELETE /inventory/items/:id — Delete item
router.delete("/items/:id", requireAuth, checkRoleActionPermission("inventory-in", "delete"), async (req, res) => {
  try {
    const existing = await prisma.inventoryItem.findUnique({
      where: { id: req.params.id },
      include: { categoryRef: true },
    });
    if (!existing) {
      return res.status(404).json({ message: "Item not found." });
    }

    // Resolve deleter ID and Name from authenticated user
    const deleterId = req.user?.id || null;
    let deleterName = "Admin";
    if (deleterId) {
      const u = await prisma.user.findUnique({
        where: { id: deleterId },
        select: { fullName: true, email: true },
      });
      if (u?.fullName || u?.email) {
        deleterName = u.fullName || u.email;
      }
    }

    // Record audit trail in DeletedInventoryItem
    await prisma.deletedInventoryItem.create({
      data: {
        originalItemId: existing.id,
        name: existing.name,
        code: existing.code,
        sku: existing.sku,
        categoryName: existing.categoryRef?.name || null,
        companyName: existing.companyName,
        vendorName: existing.vendorName,
        quantity: existing.quantity,
        unit: existing.unit,
        costPrice: existing.costPrice,
        sellingPrice: existing.sellingPrice,
        createdByName: existing.createdByName,
        updatedByName: existing.updatedByName,
        deletedById: deleterId,
        deletedByName: deleterName,
        deletedAt: new Date(),
      },
    }).catch((e) => console.warn("Failed to create deleted item log:", e));

    await prisma.inventoryItem.delete({
      where: { id: req.params.id },
    });

    res.json({
      message: `Item deleted successfully by ${deleterName}.`,
      deletedByName: deleterName,
    });
  } catch (err) {
    console.error("Failed to delete item:", err);
    res.status(500).json({ message: "Failed to delete item." });
  }
});

// GET /inventory/deleted-items — Query audit trail of deleted items
router.get("/deleted-items", requireAuth, async (req, res) => {
  try {
    const deletedItems = await prisma.deletedInventoryItem.findMany({
      orderBy: { deletedAt: "desc" },
      take: 100,
    });
    res.json({ deletedItems });
  } catch (err) {
    console.error("Failed to load deleted items:", err);
    res.status(500).json({ message: "Failed to load deleted items log." });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// 5. LEGACY GET /inventory — List all items (for backward compatibility)
// ═══════════════════════════════════════════════════════════════════════
router.get("/", requireAuth, async (req, res) => {
  try {
    const items = await prisma.inventoryItem.findMany({
      include: {
        categoryRef: {
          include: {
            parent: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });
    res.json({ items });
  } catch (err) {
    console.error("Failed to list inventory:", err);
    res.status(500).json({ message: "Failed to load inventory." });
  }
});

// GET /inventory/:id — Get single item
router.get("/:id", requireAuth, async (req, res) => {
  try {
    const item = await prisma.inventoryItem.findUnique({
      where: { id: req.params.id },
      include: { categoryRef: true },
    });
    if (!item) return res.status(404).json({ message: "Item not found." });
    res.json({ item });
  } catch (err) {
    console.error("Failed to get inventory item:", err);
    res.status(500).json({ message: "Failed to load item." });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// 6. PRODUCT ISSUANCE / ALLOCATIONS
// ═══════════════════════════════════════════════════════════════════════
const issueSchema = z.object({
  inventoryItemId: z.string().optional().nullable(),
  itemName: z.string().min(1, "Item name is required"),
  itemSku: z.string().optional().nullable(),
  issuedToPerson: z.string().min(1, "Recipient person name is required"),
  issuedToCompany: z.string().min(1, "Company / Project name is required"),
  quantity: z.number().int().min(1, "Quantity must be at least 1"),
  issueDate: z.string().or(z.date()).optional().nullable().transform((val) => (val ? new Date(val) : new Date())),
  status: z.enum(["ISSUED", "RETURNED", "CONSUMED", "DAMAGED"]).default("ISSUED"),
  notes: z.string().optional().nullable(),
});

router.get("/issues/all", requireAuth, async (req, res) => {
  try {
    const issues = await prisma.inventoryIssue.findMany({
      include: {
        inventoryItem: {
          include: {
            categoryRef: {
              include: {
                parent: {
                  include: {
                    parent: {
                      include: {
                        parent: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({ issues });
  } catch (err) {
    console.error("Failed to list issues:", err);
    res.status(500).json({ message: "Failed to load issued products." });
  }
});

router.post("/issues", requireAuth, checkRoleActionPermission("inventory-out", "create"), async (req, res) => {
  try {
    const parsed = issueSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => i.message).join(", ");
      return res.status(400).json({ message: msg });
    }
    const data = parsed.data;

    if (data.inventoryItemId) {
      const item = await prisma.inventoryItem.findUnique({ where: { id: data.inventoryItemId } });
      if (!item) return res.status(404).json({ message: "Selected inventory item not found." });
      const isReturn = data.status === "RETURNED";
      if (!isReturn && item.quantity < data.quantity) {
        return res.status(400).json({
          message: `Insufficient stock. Only ${item.quantity} units available, but ${data.quantity} requested.`,
        });
      }
      const nextQty = isReturn ? item.quantity + data.quantity : item.quantity - data.quantity;
      await prisma.inventoryItem.update({
        where: { id: data.inventoryItemId },
        data: { quantity: nextQty },
      });
      await recordStockHistory({
        itemId: data.inventoryItemId,
        previousStock: Number(item.quantity) || 0,
        newStock: Number(data.quantity) || 0,
        totalStock: Number(nextQty) || 0,
        action: isReturn ? "IN" : "OUT",
        note: isReturn
          ? `Returned by ${data.issuedToPerson || "Employee"}`
          : `Issued to ${data.issuedToPerson || "Employee"}`,
        performedBy: req.user?.fullName || req.user?.email || "Admin",
      });
    }

    if (data.status === "RETURNED" && req.body?.originalIssueId) {
      const orig = await prisma.inventoryIssue.findUnique({ where: { id: String(req.body.originalIssueId) } });
      if (orig) {
        const remaining = (Number(orig.quantity) || 0) - (Number(data.quantity) || 0);
        await prisma.inventoryIssue.update({
          where: { id: orig.id },
          data:
            remaining > 0
              ? { quantity: remaining }
              : {
                  status: "RETURNED",
                  notes: orig.notes ? `${orig.notes} [ISSUE_CLOSED]` : "[ISSUE_CLOSED]",
                },
        });
      }
    }

    const issue = await prisma.inventoryIssue.create({
      data: {
        inventoryItemId: data.inventoryItemId || null,
        itemName: data.itemName,
        assignedToPerson: data.issuedToPerson,
        companyName: data.issuedToCompany,
        quantity: data.quantity,
        issueDate: data.issueDate || new Date(),
        status: data.status || "ISSUED",
        notes: data.notes || null,
      },
      include: { inventoryItem: true },
    });

    res.status(201).json({ issue, message: "Product issued successfully." });
  } catch (err) {
    console.error("Failed to issue product:", err);
    res.status(500).json({ message: "Failed to issue product." });
  }
});

router.put("/issues/:id", requireAuth, checkRoleActionPermission("inventory-out", "edit"), async (req, res) => {
  try {
    const existing = await prisma.inventoryIssue.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: "Issue record not found." });

    const parsed = issueSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => i.message).join(", ");
      return res.status(400).json({ message: msg });
    }
    const data = parsed.data;

    if (data.status === "RETURNED" && existing.status !== "RETURNED") {
      if (existing.inventoryItemId) {
        await prisma.inventoryItem.update({
          where: { id: existing.inventoryItemId },
          data: { quantity: { increment: existing.quantity } },
        });
      } else {
        const matchedItem = await prisma.inventoryItem.findFirst({
          where: {
            OR: [
              { name: { equals: existing.itemName } },
              { code: { equals: existing.itemName } },
            ],
          },
        });
        if (matchedItem) {
          await prisma.inventoryItem.update({
            where: { id: matchedItem.id },
            data: { quantity: { increment: existing.quantity } },
          });
          data.inventoryItemId = matchedItem.id;
        } else {
          let uniqueCode = `RET${Date.now().toString().slice(-6)}`;
          const created = await prisma.inventoryItem.create({
            data: {
              name: existing.itemName,
              code: uniqueCode,
              sku: uniqueCode,
              quantity: existing.quantity,
              unit: "Nos",
              description: `Auto-restocked from Returned Material Outward / Issue (${existing.id})`,
              date: new Date(),
              createdByName: existing.assignedToPerson || "Admin",
            },
          });
          data.inventoryItemId = created.id;
        }
      }
      data.returnDate = new Date();
    }

    const issue = await prisma.inventoryIssue.update({
      where: { id: req.params.id },
      data: {
        ...(data.inventoryItemId !== undefined && { inventoryItemId: data.inventoryItemId || null }),
        ...(data.itemName !== undefined && { itemName: data.itemName }),
        ...(data.issuedToPerson !== undefined && { assignedToPerson: data.issuedToPerson }),
        ...(data.issuedToCompany !== undefined && { companyName: data.issuedToCompany }),
        ...(data.quantity !== undefined && { quantity: data.quantity }),
        ...(data.issueDate !== undefined && { issueDate: data.issueDate }),
        ...(data.returnDate !== undefined && { returnDate: data.returnDate }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.notes !== undefined && { notes: data.notes }),
      },
      include: { inventoryItem: true },
    });

    res.json({ issue, message: "Product issue record updated." });
  } catch (err) {
    console.error("Failed to update issue:", err);
    res.status(500).json({ message: "Failed to update issue record." });
  }
});

router.delete("/issues/:id", requireAuth, checkRoleActionPermission("inventory-out", "delete"), async (req, res) => {
  try {
    const existing = await prisma.inventoryIssue.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ message: "Issue record not found." });
    await prisma.inventoryIssue.delete({ where: { id: req.params.id } });
    res.json({ message: "Issue record deleted successfully." });
  } catch (err) {
    console.error("Failed to delete issue:", err);
    res.status(500).json({ message: "Failed to delete issue record." });
  }
});

export default router;
