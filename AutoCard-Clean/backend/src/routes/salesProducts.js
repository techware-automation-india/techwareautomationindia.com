import { Router } from "express";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
import { requireAuth } from "../middleware/auth.js";

const router = Router();

// GET /sales-products
router.get("/", requireAuth, async (req, res) => {
  try {
    const items = await prisma.salesProduct.findMany({
      orderBy: { createdAt: "desc" },
    });
    return res.json({ salesProducts: items });
  } catch (err) {
    console.error("Failed to fetch sales products:", err);
    return res.status(500).json({ message: "Failed to load sales products." });
  }
});

// POST /sales-products
router.post("/", requireAuth, async (req, res) => {
  try {
    const { productName, customerName, quantity, unitPrice, salesPerson, date, status } = req.body || {};
    if (!productName || !customerName) {
      return res.status(400).json({ message: "Product name and customer name are required." });
    }
    const created = await prisma.salesProduct.create({
      data: {
        productName: String(productName).trim(),
        customerName: String(customerName).trim(),
        quantity: Number(quantity) || 1,
        unitPrice: Number(unitPrice) || 0,
        salesPerson: salesPerson ? String(salesPerson).trim() : null,
        date: date || new Date().toISOString().slice(0, 10),
        status: status || "Lead",
      },
    });
    return res.status(201).json({ salesProduct: created });
  } catch (err) {
    console.error("Failed to create sales product:", err);
    return res.status(500).json({ message: "Failed to save sales product." });
  }
});

// DELETE /sales-products/:id
router.delete("/:id", requireAuth, async (req, res) => {
  try {
    await prisma.salesProduct.delete({ where: { id: req.params.id } });
    return res.json({ ok: true });
  } catch (err) {
    console.error("Failed to delete sales product:", err);
    return res.status(500).json({ message: "Failed to delete sales product." });
  }
});

export default router;
