import { Router } from "express";
import { z } from "zod";
import fs from "fs";
import path from "path";
import nodemailer from "nodemailer";
import jwt from "jsonwebtoken";
import PDFDocument from "pdfkit";

import prisma from "../prismaClient.js";
import { requireAuth } from "../middleware/auth.js";
import { checkRolePermission } from "../middleware/checkRolePermission.js";
import { handleShortageEmailOnRequest } from "../utils/shortageEmailScheduler.js";

const router = Router();
const ORDER_EMAIL_SETTINGS_FILE = path.resolve(process.cwd(), "order-email-settings.json");

function readOrderEmailSettings() {
  try {
    if (fs.existsSync(ORDER_EMAIL_SETTINGS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ORDER_EMAIL_SETTINGS_FILE, "utf8"));
      const emails = Array.isArray(parsed?.adminOrderEmails)
        ? parsed.adminOrderEmails
        : parsed?.adminOrderEmail
        ? [parsed.adminOrderEmail]
        : [];
      return {
        adminOrderEmails: emails.map((e) => String(e || "").trim()).filter(Boolean),
        notifyShortageItem: parsed?.notifyShortageItem ?? true,
        notifyOutOfStockItem: parsed?.notifyOutOfStockItem ?? true,
        notifyViewInventoryOrder: parsed?.notifyViewInventoryOrder ?? true,
        outOfStockDay: parsed?.outOfStockDay ?? 5,
        outOfStockTime: parsed?.outOfStockTime || "17:00",
        shortageDigestTime: parsed?.shortageDigestTime || "17:00",
      };
    }
  } catch (err) {
    console.warn("Failed to read order-email-settings.json:", err.message);
  }
  return {
    adminOrderEmails: [],
    notifyShortageItem: true,
    notifyOutOfStockItem: true,
    notifyViewInventoryOrder: true,
    outOfStockDay: 5,
    outOfStockTime: "17:00",
    shortageDigestTime: "17:00",
  };
}

function writeOrderEmailSettings(data) {
  fs.writeFileSync(ORDER_EMAIL_SETTINGS_FILE, JSON.stringify(data, null, 2), "utf8");
}

function formatOrderSubject(rawSubject) {
  const s = String(rawSubject || "Inventory Order").trim();
  const m = s.match(/^\[Inventory\s+(Taking|Return):\s*([^\]]+)\]\s*(.+)$/i);
  if (m) {
    const action = m[1];
    const scope = m[2].trim();
    const itemPart = m[3].replace(/\s*\([^)]*ID:\s*[^)]+\)/gi, "").trim();
    return `${scope} — ${action} Request${itemPart ? ` (${itemPart})` : ""}`;
  }
  return s;
}

async function buildOrderPdfBuffer({ requestId, employeeName, employeeEmail, subject, items, note }) {
  return new Promise((resolve) => {
    try {
      const doc = new PDFDocument({ margin: 40, size: "A4" });
      const chunks = [];
      doc.on("data", (c) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));

      const logoCandidates = [
        path.resolve(process.cwd(), "../frontend/public/techwareLogo.png"),
        path.resolve(process.cwd(), "frontend/public/techwareLogo.png"),
      ];
      const logoPath = logoCandidates.find((p) => fs.existsSync(p));

      // Header with Logo + Company Info
      if (logoPath) {
        try {
          doc.image(logoPath, 40, 35, { width: 52 });
        } catch {}
      }
      doc.fontSize(16).font("Helvetica-Bold").fillColor("#0f172a").text("Techware Automation India", 105, 36);
      doc.fontSize(9).font("Helvetica").fillColor("#475569").text("Khasra No. 1099, Vikas Nagar Industrial Area, Meerut Road", 105, 56);
      doc.text("Ghaziabad, Uttar Pradesh - 201003  |  www.techwareautomationindia.com", 105, 69);

      doc.moveTo(40, 96).lineTo(555, 96).strokeColor("#cbd5e1").lineWidth(1).stroke();

      // Title
      doc.fontSize(13).font("Helvetica-Bold").fillColor("#1e3a8a").text("INVENTORY ORDER REQUEST", 40, 108);

      // Order Metadata Box
      const boxTop = 130;
      doc.rect(40, boxTop, 515, note ? 92 : 76).fillColor("#f8fafc").fill();
      doc.rect(40, boxTop, 515, note ? 92 : 76).strokeColor("#e2e8f0").stroke();

      doc.fillColor("#0f172a").fontSize(9.5);
      doc.font("Helvetica-Bold").text("Order ID:", 52, boxTop + 10).font("Helvetica").text(`#${String(requestId).slice(0, 8)}`, 125, boxTop + 10);
      doc.font("Helvetica-Bold").text("Date:", 320, boxTop + 10).font("Helvetica").text(new Date().toLocaleString("en-IN"), 360, boxTop + 10);

      doc.font("Helvetica-Bold").text("Employee:", 52, boxTop + 28).font("Helvetica").text(`${employeeName || "Employee"}${employeeEmail ? ` (${employeeEmail})` : ""}`, 125, boxTop + 28);
      doc.font("Helvetica-Bold").text("Subject:", 52, boxTop + 46).font("Helvetica").text(formatOrderSubject(subject), 125, boxTop + 46, { width: 415 });
      if (note) {
        doc.font("Helvetica-Bold").text("Note / Reason:", 52, boxTop + 66).font("Helvetica").text(note, 125, boxTop + 66, { width: 415 });
      }

      // Table Header
      let y = boxTop + (note ? 110 : 94);
      doc.rect(40, y, 515, 24).fillColor("#1e3a8a").fill();
      doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(9);
      doc.text("S.No", 44, y + 7, { width: 28, align: "center" });
      doc.text("Item Name", 76, y + 7, { width: 140 });
      doc.text("SKU / Code", 220, y + 7, { width: 85 });
      doc.text("Technical Specification", 310, y + 7, { width: 160 });
      doc.text("Qty", 475, y + 7, { width: 75, align: "right" });
      y += 24;

      // Table Rows
      items.forEach((it, idx) => {
        if (y > 750) {
          doc.addPage();
          y = 50;
        }
        if (idx % 2 === 1) {
          doc.rect(40, y, 515, 24).fillColor("#f8fafc").fill();
        }
        doc.rect(40, y, 515, 24).strokeColor("#e2e8f0").stroke();
        doc.fillColor("#0f172a").font("Helvetica-Bold").fontSize(9);
        doc.text(String(idx + 1), 44, y + 7, { width: 28, align: "center" });
        doc.text(it.name || "—", 76, y + 7, { width: 140 });
        doc.font("Helvetica").fillColor("#334155").text(it.code || "—", 220, y + 7, { width: 85 });
        doc.font("Helvetica-Bold").fillColor("#0f172a").text(it.specs || "—", 310, y + 7, { width: 160 });
        doc.text(`${it.qty} ${it.unit || "Nos"}`, 475, y + 7, { width: 75, align: "right" });
        y += 24;
      });

      doc.end();
    } catch {
      resolve(null);
    }
  });
}

function parseOrderItemsFromDescription(description) {
  const text = String(description || "");
  const lines = text.split("\n");
  const items = [];
  let note = "";

  const category = text.match(/Category:\s*([^\n\r|]+)/i)?.[1]?.trim() || "";
  const projectName = text.match(/Project Name:\s*([^\n\r|]+)/i)?.[1]?.trim() || "";
  const projectCode = text.match(/Project Code:\s*([^\n\r|]+)/i)?.[1]?.trim() || "";
  const actionType = text.match(/Action Type:\s*([^\n\r|]+)/i)?.[1]?.trim() || "";
  const urgency = text.match(/Urgency Level:\s*([^\n\r|]+)/i)?.[1]?.trim() || "";

  for (const line of lines) {
    const m = line.match(/^\d+\.\s*(.+?)\s*\(([^)]+)\)\s*[—-]\s*Qty:\s*(\d+)\s*(.*)$/i);
    if (m) {
      items.push({ name: m[1].trim(), code: m[2].trim(), qty: m[3].trim(), unit: (m[4] || "Nos").trim() });
      continue;
    }
    const m2 = line.match(/^\d+\.\s*\[([^\]]+)\]\s*(.+?)\s*\(Qty:\s*(\d+)(?:,\s*([^,)]+))?/i);
    if (m2) {
      items.push({ code: m2[1].trim(), name: m2[2].trim(), qty: m2[3].trim(), unit: (m2[4] || "Nos").trim() });
      continue;
    }
    if (/^(?:Note\s*\/\s*Reason|Purpose\s*\/\s*Work Details\s*\/\s*Remarks):/i.test(line)) {
      note = line.replace(/^(?:Note\s*\/\s*Reason|Purpose\s*\/\s*Work Details\s*\/\s*Remarks):\s*/i, "").trim();
    }
  }

  if (items.length === 0) {
    const pid = text.match(/Product ID:\s*([^\n\r|]+)/i)?.[1]?.trim() || "";
    const iname = text.match(/Item Name:\s*([^\n\r|]+)/i)?.[1]?.trim() || text.match(/Tool \/ Item Name:\s*([^\n\r|]+)/i)?.[1]?.trim() || "";
    const qty = text.match(/Quantity:\s*(\d+)/i)?.[1]?.trim() || "";
    const unit = text.match(/Unit:\s*([^\n\r|]+)/i)?.[1]?.trim() || "Nos";
    if (pid || iname) {
      items.push({ name: iname || pid, code: pid || "—", qty: qty || "1", unit });
    }
  }

  return { items, note, category, projectName, projectCode, actionType, urgency };
}

async function sendAdminOrderEmail({ adminOrderEmails, requestId, employeeName, employeeEmail, subject, description, baseUrl }) {
  if (!Array.isArray(adminOrderEmails) || adminOrderEmails.length === 0) return;
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) return;
  try {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });
    const secret = process.env.JWT_SECRET || "change_me_to_a_long_random_string";
    const approveToken = jwt.sign({ requestId, action: "APPROVED" }, secret, { expiresIn: "48h" });
    const rejectToken = jwt.sign({ requestId, action: "REJECTED" }, secret, { expiresIn: "48h" });
    const approveUrl = `${baseUrl}/api/requests/email-action?token=${encodeURIComponent(approveToken)}`;
    const rejectUrl = `${baseUrl}/api/requests/email-action?token=${encodeURIComponent(rejectToken)}`;

    const { items, note, category, projectName, projectCode, actionType, urgency } = parseOrderItemsFromDescription(description);

    // Enrich items with Technical Specification from inventoryItem
    let hasOutOfStockItem = false;
    for (const it of items) {
      try {
        const inv = await prisma.inventoryItem.findFirst({
          where: {
            OR: [
              ...(it.code && it.code !== "—" ? [{ code: it.code }, { sku: it.code }] : []),
              ...(it.name ? [{ name: it.name }] : []),
            ],
          },
          select: { specifications: true, description: true, quantity: true },
        });
        if (inv && Number(inv.quantity || 0) <= 0) {
          hasOutOfStockItem = true;
        }
        let specStr = "";
        if (inv?.specifications) {
          let raw = inv.specifications;
          if (typeof raw === "string") {
            try { raw = JSON.parse(raw); } catch {}
          }
          if (Array.isArray(raw)) {
            specStr = raw.filter((s) => s && (s.key || s.value)).map((s) => `${s.key || ""}: ${s.value || ""}`.trim()).join(", ");
          } else if (raw && typeof raw === "object") {
            specStr = Object.entries(raw).map(([k, v]) => `${k}: ${v}`).join(", ");
          }
        }
        it.specs = specStr || inv?.description || "—";
      } catch {
        it.specs = "—";
      }
    }

    const pdfBuffer = items.length > 0
      ? await buildOrderPdfBuffer({ requestId, employeeName, employeeEmail, subject, items, note })
      : null;

    const catLower = category.toLowerCase();
    const emailHeading =
      catLower === "project" || projectName
        ? `Project Material Request${projectName ? ` — ${projectName}` : ""}`
        : catLower.includes("tool")
        ? `Tools Request${actionType ? ` (${actionType})` : ""}`
        : "New Inventory Order Request";

    const detailRows = [
      `<tr><td style="padding: 6px 10px; color: #64748b; font-weight: 600; width: 130px;">Requested By</td><td style="padding: 6px 10px; color: #0f172a; font-weight: 600;">${employeeName || "Employee"}${employeeEmail ? ` (${employeeEmail})` : ""}</td></tr>`,
      category ? `<tr><td style="padding: 6px 10px; color: #64748b; font-weight: 600;">Request Type</td><td style="padding: 6px 10px; color: #0f172a;">${category}${actionType ? ` — ${actionType}` : ""}</td></tr>` : "",
      projectName ? `<tr><td style="padding: 6px 10px; color: #64748b; font-weight: 600;">Project</td><td style="padding: 6px 10px; color: #0f172a;">${projectName}${projectCode ? ` (${projectCode})` : ""}</td></tr>` : "",
      urgency ? `<tr><td style="padding: 6px 10px; color: #64748b; font-weight: 600;">Urgency</td><td style="padding: 6px 10px; color: ${urgency.toLowerCase().includes("emg") || urgency.toLowerCase().includes("emergency") ? "#e11d48" : "#0f172a"}; font-weight: 600;">${urgency}</td></tr>` : "",
      note ? `<tr><td style="padding: 6px 10px; color: #64748b; font-weight: 600;">Note / Reason</td><td style="padding: 6px 10px; color: #334155;">${note}</td></tr>` : "",
    ].filter(Boolean).join("");

    const rowsHtml = items.length > 0
      ? items.map((it, idx) => `
          <tr>
            <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: center;">${idx + 1}</td>
            <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${it.name}</td>
            <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace; color: #475569;">${it.code}</td>
            <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; color: #0f172a; font-weight: 600;">${it.specs || "—"}</td>
            <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: 700;">${it.qty} ${it.unit}</td>
          </tr>
        `).join("")
      : `<tr><td colspan="5" style="padding: 10px; color: #334155;">${String(description || "").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br/>")}</td></tr>`;

    await transporter.sendMail({
      from: `"Techware Automation India" <${process.env.EMAIL_USER}>`,
      to: adminOrderEmails.join(", "),
      subject: formatOrderSubject(subject),
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
          <h2 style="color: #0f172a; margin: 0 0 6px;">${emailHeading}</h2>
          <p style="color: #64748b; font-size: 13px; margin: 0 0 16px;">Order #${String(requestId).slice(0, 8)} • Techware Automation India</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 16px;">
            <tbody>${detailRows}</tbody>
          </table>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
            <thead>
              <tr style="background: #f1f5f9; color: #0f172a; text-align: left;">
                <th style="padding: 9px 10px; text-align: center; width: 45px;">S.No</th>
                <th style="padding: 9px 10px;">Item Name</th>
                <th style="padding: 9px 10px;">SKU / Code</th>
                <th style="padding: 9px 10px;">Technical Specification</th>
                <th style="padding: 9px 10px; text-align: right;">Quantity</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          ${hasOutOfStockItem ? `
          <div style="margin-top: 18px; padding: 10px 14px; background: #fff1f2; border: 1px solid #fecdd3; border-radius: 8px; color: #be123c; font-size: 13px; font-weight: 600;">
            One or more requested items are currently Out of Stock.
          </div>` : ""}
        </div>
      `,
      ...(pdfBuffer
        ? {
            attachments: [
              {
                filename: `Inventory_Order_${String(requestId).slice(0, 8)}.pdf`,
                content: pdfBuffer,
                contentType: "application/pdf",
              },
            ],
          }
        : {}),
    });
    console.log(`📧 Admin order email sent to ${adminOrderEmails.join(", ")}`);
  } catch (err) {
    console.warn("Failed to send admin order email:", err.message);
  }
}

/*
|--------------------------------------------------------------------------
| AUTH
|--------------------------------------------------------------------------
*/

// Public email action endpoint (must be before router.use(requireAuth))
router.get("/email-action", async (req, res) => {
  try {
    const token = String(req.query.token || "");
    const secret = process.env.JWT_SECRET || "change_me_to_a_long_random_string";
    const payload = jwt.verify(token, secret);
    const { requestId, action } = payload || {};
    if (!requestId || !["APPROVED", "REJECTED"].includes(action)) {
      return res.status(400).send("<h3>Invalid action link.</h3>");
    }
    const existing = await prisma.employeeRequest.findUnique({ where: { id: requestId } });
    if (!existing) {
      return res.status(404).send("<h3>Order request not found.</h3>");
    }
    if (existing.status !== "PENDING") {
      return res.send(`<h3>This order has already been ${existing.status.toLowerCase()}.</h3>`);
    }
    await prisma.employeeRequest.update({
      where: { id: requestId },
      data: {
        status: action,
        reviewNote: `${action === "APPROVED" ? "Approved" : "Rejected"} via Admin Email.`,
        reviewedAt: new Date(),
      },
    });
    return res.send(`<div style="font-family: Arial, sans-serif; padding: 32px; text-align: center;"><h2>Order ${action === "APPROVED" ? "Approved ✅" : "Rejected ❌"}</h2><p>Request #${requestId.slice(0, 8)} has been updated.</p></div>`);
  } catch (err) {
    return res.status(400).send("<h3>This approval link is invalid or has expired.</h3>");
  }
});

router.use(requireAuth);

router.get("/order-email-settings", async (_req, res) => {
  try {
    const dbSetting = await prisma.orderEmailSetting?.findUnique({ where: { id: "default" } });
    if (dbSetting) {
      return res.json({
        adminOrderEmails: Array.isArray(dbSetting.adminOrderEmails) ? dbSetting.adminOrderEmails : [],
        notifyShortageItem: Boolean(dbSetting.notifyShortageItem),
        notifyOutOfStockItem: Boolean(dbSetting.notifyOutOfStockItem),
        notifyViewInventoryOrder: Boolean(dbSetting.notifyViewInventoryOrder),
        outOfStockDay: dbSetting.outOfStockDay ?? 5,
        outOfStockTime: dbSetting.outOfStockTime || "17:00",
        shortageDigestTime: dbSetting.shortageDigestTime || "17:00",
      });
    }
  } catch {}
  res.json(readOrderEmailSettings());
});

router.put("/order-email-settings", checkRolePermission(["inventory", "inventory-settings", "admin"]), async (req, res) => {
  const raw = req.body?.adminOrderEmails ?? req.body?.adminOrderEmail ?? [];
  const list = Array.isArray(raw) ? raw : String(raw).split(",");
  const adminOrderEmails = Array.from(
    new Set(list.map((e) => String(e || "").trim()).filter(Boolean))
  );
  for (const email of adminOrderEmails) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: `Invalid email address: ${email}` });
    }
  }
  const cleanDays = Array.isArray(req.body?.outOfStockDays)
    ? [...new Set(req.body.outOfStockDays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : [Number.isInteger(Number(req.body?.outOfStockDay)) ? Number(req.body.outOfStockDay) : 5];
  const updated = {
    adminOrderEmails,
    notifyShortageItem: req.body?.notifyShortageItem ?? true,
    notifyOutOfStockItem: req.body?.notifyOutOfStockItem ?? true,
    notifyViewInventoryOrder: req.body?.notifyViewInventoryOrder ?? true,
    outOfStockDay: cleanDays[0] ?? 5,
    outOfStockDays: cleanDays,
    outOfStockTime: /^\d{2}:\d{2}$/.test(String(req.body?.outOfStockTime || "")) ? String(req.body.outOfStockTime) : "17:00",
    shortageDigestTime: /^\d{2}:\d{2}$/.test(String(req.body?.shortageDigestTime || "")) ? String(req.body.shortageDigestTime) : "17:00",
  };
  try {
    await prisma.orderEmailSetting?.upsert({
      where: { id: "default" },
      update: updated,
      create: { id: "default", ...updated },
    });
  } catch (dbErr) {
    console.warn("OrderEmailSetting DB upsert skipped:", dbErr.message);
  }
  writeOrderEmailSettings(updated);
  res.json(updated);
});

/*
|--------------------------------------------------------------------------
| CONSTANTS
|--------------------------------------------------------------------------
*/

const CORRECTION_MARKER = "[ATTENDANCE_CORRECTION]";

/*
|--------------------------------------------------------------------------
| VALIDATION
|--------------------------------------------------------------------------
*/

const reviewSchema = z.object({
  note: z.string().optional(),
  reason: z.string().optional(),
  approvedItems: z
    .array(
      z.object({
        code: z.string().optional(),
        name: z.string().optional(),
        approvedQty: z.number().int().min(0),
        requestedQty: z.number().int().optional(),
        unit: z.string().optional(),
      })
    )
    .optional(),
});

const employeeRequestSchema = z.object({
  type: z
    .enum(["GENERAL", "DOCUMENT", "EQUIPMENT", "CORRECTION", "OTHER"])
    .default("GENERAL"),

  subject: z.string().trim().min(1).max(160),

  description: z.string().trim().max(5000).optional().or(z.literal("")),
});

/*
|--------------------------------------------------------------------------
| PARSE FORGOT PUNCH REQUEST
|--------------------------------------------------------------------------
|
| Expected frontend description:
|
| Forgot Punch request for Check In on 2026-09-10 at check in 10:42.
|
| reason
|
| [ATTENDANCE_CORRECTION]
| {"date":"2026-09-10",
|  "punchType":"check-in",
|  "checkInTime":"10:42",
|  "checkOutTime":null}
|
|--------------------------------------------------------------------------
*/

function parseCorrectionRequest(description) {
  if (typeof description !== "string") {
    return null;
  }

  const markerIndex = description.lastIndexOf(CORRECTION_MARKER);

  if (markerIndex < 0) {
    return null;
  }

  const readableDescription = description
    .slice(0, markerIndex)
    .trim();
  const checkInLocation =
    readableDescription.match(/(?:^|\n)\s*Check-In Location:\s*([^\r\n]+)/i)?.[1]?.trim() || null;
  const checkOutLocation =
    readableDescription.match(/(?:^|\n)\s*Check-Out Location:\s*([^\r\n]+)/i)?.[1]?.trim() || null;

  /*
   * Extract reason.
   */
  const reasonMatches = [...readableDescription.matchAll(/Reason:\s*(.*?)(?=\s*(?:\.\s*Pending admin approval|\.\s*Admin approved|\.\s*Admin rejected|Pending admin approval|Admin approved|Admin rejected)\b|\s*\||$)/gi)];
  let extractedReason = "";
  if (reasonMatches.length > 0) {
    extractedReason = reasonMatches.map(m => m[1].trim()).filter(Boolean).join(" | ");
  }

  const separatedReason = readableDescription
    .split("\n\n")
    .slice(1)
    .join("\n\n")
    .trim();

  let fallbackReason =
    separatedReason ||
    readableDescription
      .replace(
        /^(?:Forgot Punch|Time Edit) request for .*? on \d{4}-\d{2}-\d{2} at .*?(?:\.\s*|$)/i,
        "",
      )
      .trim();

  // Strip system messages and location tags if present
  fallbackReason = fallbackReason
    .replace(/^Checkin:?[^|]*\|?/i, "")
    .replace(/Checkout [^.]*\./i, "")
    .replace(/(?:^|\n)\s*Check-In Location:\s*[^\r\n]*/gi, "")
    .replace(/(?:^|\n)\s*Check-Out Location:\s*[^\r\n]*/gi, "")
    .replace(/Pending admin approval\.?/gi, "")
    .replace(/Reason:\s*/gi, "")
    .replace(/\|/g, "")
    .trim();

  const reason = (extractedReason || fallbackReason)
    .replace(/(?:^|\n)\s*Check-In Location:\s*[^\r\n]*/gi, "")
    .replace(/(?:^|\n)\s*Check-Out Location:\s*[^\r\n]*/gi, "")
    .trim();

  /*
   * Parse correction JSON safely.
   */
  try {
    const jsonText = description
      .slice(markerIndex + CORRECTION_MARKER.length)
      .trim();

    if (!jsonText) {
      return null;
    }

    let data;

    try {
      data = JSON.parse(jsonText);
    } catch (jsonError) {
      // Recover the fields needed for display and approval from old truncated records.
      const readString = (key) =>
        jsonText.match(new RegExp(`"${key}"\\s*:\\s*"([^"\\r\\n]*)"`))?.[1] || null;

      data = {
        date: readString("date"),
        checkOutDate: readString("checkOutDate"),
        punchType: readString("punchType"),
        checkInTime: readString("checkInTime"),
        checkOutTime: readString("checkOutTime"),
        reason: readString("reason"),
        checkInReason: readString("checkInReason"),
        checkOutReason: readString("checkOutReason"),
        checkInDistance: readString("checkInDistance"),
        checkOutDistance: readString("checkOutDistance"),
        attendanceId: readString("attendanceId"),
        checkInLatitude: readString("checkInLatitude"),
        checkInLongitude: readString("checkInLongitude"),
        checkOutLatitude: readString("checkOutLatitude"),
        checkOutLongitude: readString("checkOutLongitude"),
        originalCheckInTime: readString("originalCheckInTime"),
        originalCheckOutTime: readString("originalCheckOutTime"),
        checkInLocation: readString("checkInLocation"),
        checkOutLocation: readString("checkOutLocation"),
        checkInLocationSource: readString("checkInLocationSource"),
        checkOutLocationSource: readString("checkOutLocationSource"),
        isOvernight: /"isOvernight"\s*:\s*true/.test(jsonText),
      };
    }

    if (!data || typeof data !== "object") {
      return null;
    }

    if (!data.date) {
      return null;
    }

    if (
      !["check-in", "check-out", "both", "time-edit"].includes(
        data.punchType,
      )
    ) {
      return null;
    }

    const parseCoord = (val) => {
      const n = Number(val);
      return Number.isFinite(n) ? n : null;
    };

    return {
      date: data.date,

      checkOutDate: data.checkOutDate || null,

      punchType: data.punchType,

      checkInTime:
        data.checkInTime || null,

      checkOutTime:
        data.checkOutTime || null,

      checkInReason:
        data.checkInReason || null,

      checkOutReason:
        data.checkOutReason || null,

      checkInDistance:
        data.checkInDistance || null,

      checkOutDistance:
        data.checkOutDistance || null,

      originalCheckInTime:
        data.originalCheckInTime || null,

      originalCheckOutTime:
        data.originalCheckOutTime || null,

      checkInLocation:
        data.checkInLocation || checkInLocation,

      checkOutLocation:
        data.checkOutLocation || checkOutLocation,

      checkInLocationSource:
        data.checkInLocationSource || null,

      checkOutLocationSource:
        data.checkOutLocationSource || null,

      attendanceId: data.attendanceId || null,

      checkInLatitude: parseCoord(data.checkInLatitude),
      checkInLongitude: parseCoord(data.checkInLongitude),
      checkOutLatitude: parseCoord(data.checkOutLatitude),
      checkOutLongitude: parseCoord(data.checkOutLongitude),

      isOvernight: Boolean(data.isOvernight),

      reason: (typeof data.reason === "string" && data.reason.trim())
        ? data.reason.trim()
        : reason,
    };
  } catch (error) {
    console.warn(
      "⚠️ Failed to parse attendance correction. Request skipped.",
    );

    return null;
  }
}

function buildCorrectionDescription(correction) {
  const reason = correction.reason?.trim() || "";
  const readableReason = correction.checkInReason ? `Reason: ${correction.checkInReason}` : reason;

  const readableText =
    correction.punchType === "time-edit"
      ? (readableReason ? readableReason : "Time edit request.")
      : (`Forgot Punch request for ${correction.punchType} on ${correction.date}.` + (readableReason ? `\n\n${readableReason}` : ""));

  const metadata = JSON.stringify({
    date: correction.date,
    checkOutDate: correction.checkOutDate || null,
    punchType: correction.punchType,
    checkInTime: correction.checkInTime || null,
    checkOutTime: correction.checkOutTime || null,
    checkInReason: correction.checkInReason || null,
    checkOutReason: correction.checkOutReason || null,
    checkInDistance: correction.checkInDistance || null,
    checkOutDistance: correction.checkOutDistance || null,
    attendanceId: correction.attendanceId || null,
    checkInLatitude: correction.checkInLatitude ?? null,
    checkInLongitude: correction.checkInLongitude ?? null,
    checkOutLatitude: correction.checkOutLatitude ?? null,
    checkOutLongitude: correction.checkOutLongitude ?? null,
    isOvernight: Boolean(correction.isOvernight),
    originalCheckInTime: correction.originalCheckInTime || null,
    originalCheckOutTime: correction.originalCheckOutTime || null,
    checkInLocation: correction.checkInLocation || null,
    checkOutLocation: correction.checkOutLocation || null,
    checkInLocationSource: correction.checkInLocationSource || null,
    checkOutLocationSource: correction.checkOutLocationSource || null,
    reason: correction.reason || correction.checkInReason || "",
  });

  return `${readableText}\n\n${CORRECTION_MARKER}${metadata}`;
}

function formatTime12h(time) {
  if (!time) return "—";
  if (time instanceof Date) {
    return time.toLocaleTimeString("en-US", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  }
  const parts = String(time).split(":");
  if (parts.length < 2) return String(time);
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return String(time);
  const ampm = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 || 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${ampm}`;
}

/*
|--------------------------------------------------------------------------
| DATE HELPERS
|--------------------------------------------------------------------------
*/

function getDateKey(value) {
  if (!value) {
    return null;
  }

  if (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return value;
  }

  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toISOString().slice(0, 10);
}

function getIndiaDateKey(value) {
  if (!value) {
    return null;
  }

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/*
|--------------------------------------------------------------------------
| PRISMA SAFE ATTENDANCE DATE RANGE
|--------------------------------------------------------------------------
|
| Attendance dates are based on IST.
|
| 00:00 IST = previous day 18:30 UTC
|
|--------------------------------------------------------------------------
*/

function getAttendanceDayRange(value) {
  const dateText = getDateKey(value);

  if (
    !dateText ||
    !/^\d{4}-\d{2}-\d{2}$/.test(dateText)
  ) {
    return null;
  }

  const start = new Date(
    `${dateText}T00:00:00.000+05:30`,
  );

  const end = new Date(
    `${dateText}T23:59:59.999+05:30`,
  );

  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime())
  ) {
    return null;
  }

  return {
    start,
    end,
  };
}

/*
|--------------------------------------------------------------------------
| TIME â†’ DATE
|--------------------------------------------------------------------------
*/

function timeToDate(dateText, timeText) {
  if (!dateText || !timeText) {
    return null;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
    return null;
  }

  let cleanTime = String(timeText).trim();
  if (cleanTime.includes("T")) {
    cleanTime = cleanTime.split("T")[1];
  }
  const ampmMatch = cleanTime.match(/(\d{1,2}):(\d{1,2})(?::\d{1,2})?\s*(AM|PM)?/i);
  if (!ampmMatch) return null;

  let hours = parseInt(ampmMatch[1], 10);
  const minutes = Number(ampmMatch[2]);
  const modifier = ampmMatch[3]?.toUpperCase();

  if (modifier === "PM" && hours < 12) hours += 12;
  if (modifier === "AM" && hours === 12) hours = 0;

  if (
    Number.isNaN(hours) ||
    Number.isNaN(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }

  const hStr = String(hours).padStart(2, "0");
  const mStr = String(minutes).padStart(2, "0");

  const result = new Date(`${dateText}T${hStr}:${mStr}:00+05:30`);

  if (Number.isNaN(result.getTime())) {
    return null;
  }

  return result;
}

/*
|--------------------------------------------------------------------------
| WORKED HOURS
|--------------------------------------------------------------------------
*/

function calculateWorkedHours(checkIn, checkOut) {
  if (!checkIn || !checkOut) {
    return null;
  }

  const start =
    checkIn instanceof Date
      ? checkIn
      : new Date(checkIn);

  const end =
    checkOut instanceof Date
      ? checkOut
      : new Date(checkOut);

  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime())
  ) {
    return null;
  }

  const difference =
    end.getTime() - start.getTime();

  if (difference <= 0) {
    return null;
  }

  return Number(
    (difference / 3600000).toFixed(2),
  );
}

function calculateOvertimeHours(workedHours, isHolidayOrSunday = false) {
  if (workedHours == null) return 0;
  const hours = Number(workedHours);
  if (!Number.isFinite(hours) || hours <= 0) return 0;

  const rawMinutes = Math.round(hours * 60);
  const roundedOtMinutes = Math.floor(rawMinutes / 15) * 15;
  return roundedOtMinutes > 0 ? parseFloat((roundedOtMinutes / 60).toFixed(2)) : 0;
}

/*
|--------------------------------------------------------------------------
| PUNCH HELPER
|--------------------------------------------------------------------------
*/

function punchIncludes(corrOrType, punch) {
  if (!corrOrType) return false;
  if (typeof corrOrType === "string") {
    return corrOrType === "both" || corrOrType === "time-edit" || corrOrType === punch;
  }
  if (corrOrType.punchType === "both") return true;
  if (corrOrType.punchType === punch) return true;
  if (corrOrType.punchType === "time-edit") {
    if (punch === "check-in") return Boolean(corrOrType.checkInTime);
    if (punch === "check-out") return Boolean(corrOrType.checkOutTime);
  }
  return false;
}

/*
|--------------------------------------------------------------------------
| EMPLOYEE PROFILE
|--------------------------------------------------------------------------
*/

async function getEmployeeProfile(userId) {
  if (!userId) {
    return null;
  }

  let profile = await prisma.employeeProfile.findFirst({
    where: {
      OR: [
        { userId },
        { id: userId },
      ],
    },
  });

  if (!profile) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (user && user.role === "ADMIN") {
      profile = await prisma.employeeProfile.create({
        data: {
          userId: user.id,
          employeeCode: "ADMIN",
          jobTitle: "Administrator",
          onboardingStatus: "APPROVED",
        },
      });
    }
  }

  return profile;
}

/*
|--------------------------------------------------------------------------
| FORMAT ADMIN NOTIFICATION
|--------------------------------------------------------------------------
*/

async function formatCorrectionNotification(
  description,
  employeeId = null,
  requestStatus = null,
) {
  const correction =
    parseCorrectionRequest(description);

  if (!correction) {
    return null;
  }

  let effectiveCheckIn = correction.checkInTime;
  let effectiveCheckOut = correction.checkOutTime;
  let originalCheckInTime = correction.originalCheckInTime || null;
  let originalCheckOutTime = correction.originalCheckOutTime || null;
  let existingCoords = null;

  // Only look up attendance if effective check in / check out is missing
  const needsCheckIn = !effectiveCheckIn && correction.punchType !== 'check-out' && correction.punchType !== 'checkout';
  const needsCheckOut = !effectiveCheckOut && correction.punchType !== 'check-in' && correction.punchType !== 'checkin';

  if (employeeId && (correction.attendanceId || (correction.date && (needsCheckIn || needsCheckOut)))) {
    try {
      let existingAttendance = null;
      if (correction.attendanceId) {
        existingAttendance = await prisma.attendance.findUnique({
          where: { id: correction.attendanceId },
          select: {
            id: true,
            checkIn: true,
            checkOut: true,
            checkInLatitude: true,
            checkInLongitude: true,
            checkOutLatitude: true,
            checkOutLongitude: true,
            note: true,
          },
        });
      }

      if (!existingAttendance && correction.date && (needsCheckIn || needsCheckOut)) {
        const attendanceRange = getAttendanceDayRange(correction.date);
        if (attendanceRange) {
          existingAttendance = await prisma.attendance.findFirst({
            where: {
              employeeId,
              date: {
                gte: attendanceRange.start,
                lt: new Date(attendanceRange.end.getTime() + 1),
              },
            },
            select: {
              id: true,
              checkIn: true,
              checkOut: true,
              checkInLatitude: true,
              checkInLongitude: true,
              checkOutLatitude: true,
              checkOutLongitude: true,
              note: true,
            },
          });
        }
      }

      if (!effectiveCheckIn && existingAttendance?.checkIn) {
        effectiveCheckIn = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date(existingAttendance.checkIn));
      }
      if (!originalCheckInTime && requestStatus === 'PENDING' && existingAttendance?.checkIn) {
        originalCheckInTime = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date(existingAttendance.checkIn));
      }
      if (!effectiveCheckOut && existingAttendance?.checkOut) {
        effectiveCheckOut = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date(existingAttendance.checkOut));
      }
      if (!originalCheckOutTime && requestStatus === 'PENDING' && existingAttendance?.checkOut) {
        originalCheckOutTime = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date(existingAttendance.checkOut));
      }
      if (existingAttendance) {
        existingCoords = {
          checkInLatitude: existingAttendance.checkInLatitude,
          checkInLongitude: existingAttendance.checkInLongitude,
          checkOutLatitude: existingAttendance.checkOutLatitude,
          checkOutLongitude: existingAttendance.checkOutLongitude,
        };
      }
    } catch {
      // Non-fatal fallback
    }
  }

  const isCheckOutOnly = correction.punchType === "check-out" || correction.punchType === "checkout";
  const isCheckInOnly = correction.punchType === "check-in" || correction.punchType === "checkin";

  const finalCheckInLat =
    isCheckOutOnly || correction.checkInLocationSource === "forgot-punch"
      ? null
      : correction.checkInLatitude ?? existingCoords?.checkInLatitude ?? null;
  const finalCheckInLng =
    isCheckOutOnly || correction.checkInLocationSource === "forgot-punch"
      ? null
      : correction.checkInLongitude ?? existingCoords?.checkInLongitude ?? null;
  const finalCheckOutLat =
    isCheckInOnly || correction.checkOutLocationSource === "forgot-punch"
      ? null
      : correction.checkOutLatitude ?? existingCoords?.checkOutLatitude ?? null;
  const finalCheckOutLng =
    isCheckInOnly || correction.checkOutLocationSource === "forgot-punch"
      ? null
      : correction.checkOutLongitude ?? existingCoords?.checkOutLongitude ?? null;

  return {
    subject: correction.punchType === "time-edit" ? "Time Edit Request" : "Forgot Punch Request",

    type: "ATTENDANCE_CORRECTION",

    punchType: correction.punchType,

    date: correction.date,

    checkInTime: effectiveCheckIn || null,

    checkOutTime: effectiveCheckOut || null,

    checkInReason: correction.checkInReason || null,
    checkOutReason: correction.checkOutReason || null,
    checkInDistance: correction.checkInDistance || null,
    checkOutDistance: correction.checkOutDistance || null,

    originalCheckInTime,
    originalCheckOutTime,

    checkInLatitude: finalCheckInLat,
    checkInLongitude: finalCheckInLng,
    checkOutLatitude: finalCheckOutLat,
    checkOutLongitude: finalCheckOutLng,
    checkInLocation: correction.checkInLocation || null,
    checkOutLocation: correction.checkOutLocation || null,
    checkInLocationSource: correction.checkInLocationSource || null,
    checkOutLocationSource: correction.checkOutLocationSource || null,

    reason: correction.reason || "",
  };
}

/*
|--------------------------------------------------------------------------
| EMPLOYEE - GET MY REQUESTS
|--------------------------------------------------------------------------
|
| GET /api/requests/my
|
| ONLY EMPLOYEE
|
|--------------------------------------------------------------------------
*/

router.get("/my", async (req, res) => {
  console.log("📥 GET /api/requests/my");
  console.log("👤 Auth user:", req.user);

  try {
    if (!req.user) {
      return res.status(401).json({
        message: "Authentication required.",
      });
    }

    const employee =
      await getEmployeeProfile(req.user.id);

    if (!employee) {
      return res.status(404).json({
        message: "Employee profile not found.",
      });
    }

    const requests =
      await prisma.employeeRequest.findMany({
        where: {
          employeeId: employee.id,
        },
        include: {
          reviewedBy: {
            select: {
              fullName: true,
            },
          },
          employee: {
            include: {
              user: {
                select: {
                  fullName: true,
                  email: true,
                  role: true,
                },
              },
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      });

    const visibleRequests = requests.filter(
      (r) =>
        !(
          r.type === "CORRECTION" &&
          (r.employee?.user?.role === "ADMIN" ||
            String(r.reviewNote || "").includes("Auto-approved (Admin request"))
        )
    );

    const result = await Promise.all(
      visibleRequests.map(async (request) => {
        const notification =
          request.type === "CORRECTION"
            ? await formatCorrectionNotification(
                request.description,
                request.employeeId || employee.id,
                request.status,
              )
            : null;

        return {
          ...request,
          notification,
          checkInLatitude: notification?.checkInLatitude ?? null,
          checkInLongitude: notification?.checkInLongitude ?? null,
          checkOutLatitude: notification?.checkOutLatitude ?? null,
          checkOutLongitude: notification?.checkOutLongitude ?? null,
        };
      }),
    );

    return res.json({
      requests: result,
    });
  } catch (error) {
    console.error(
      "❌ GET /requests/my:",
      error,
    );

    return res.status(500).json({
      message:
        error?.message ||
        "Failed to load your requests.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| EMPLOYEE - CREATE REQUEST
|--------------------------------------------------------------------------
|
| POST /api/requests/my
|
| ONLY EMPLOYEE
|
|--------------------------------------------------------------------------
*/

router.post(["/my", "/"], async (req, res) => {
  console.log("======================================");
  console.log("📥 POST /api/requests");
  console.log("👤 USER:", req.user);
  console.log("📦 BODY:", req.body);
  console.log("======================================");

  try {
    if (!req.user) {
      return res.status(401).json({
        message: "Authentication required.",
      });
    }

    let employee = await getEmployeeProfile(req.user.id);
    if (!employee && req.user.role === "ADMIN") {
      employee = await prisma.employeeProfile.create({
        data: {
          userId: req.user.id,
          employeeCode: `ADM-${String(req.user.id).slice(-4).toUpperCase()}`,
          department: "Administration",
          designation: "System Admin",
        },
        include: { user: true },
      });
    }
    if (!employee) {
      return res.status(404).json({
        message: "Employee profile not found for this account.",
      });
    }

    /*
    |--------------------------------------------------------------------------
    | VALIDATE REQUEST
    |--------------------------------------------------------------------------
    */

    const parsed =
      employeeRequestSchema.safeParse(
        req.body || {},
      );

    if (!parsed.success) {
      console.log(
        "❌ Validation error:",
        parsed.error.flatten(),
      );

      return res.status(400).json({
        message:
          "Subject and valid request details are required.",

        errors: parsed.error.flatten(),
      });
    }

    // Requests (Forgot Punch, Equipment, Leave, General) are default base services.
    // Admin, custom Admin roles, and all employees have default access to submit requests.
    // No role-based blocking for default request submissions.



    console.log(
      "✅ Employee:",
      employee.id,
    );

    /*
    |--------------------------------------------------------------------------
    | PARSE CORRECTION
    |--------------------------------------------------------------------------
    */

    let correction = null;

    if (parsed.data.type === "CORRECTION") {
      correction =
        parseCorrectionRequest(
          parsed.data.description,
        );

      if (!correction) {
        return res.status(400).json({
          message: "Invalid Forgot Punch data.",
        });
      }

      if (!correction.date) {
        return res.status(400).json({
          message:
            "Attendance date is required.",
        });
      }

      const reqDate = new Date(`${correction.date}T00:00:00+05:30`);
      const reqDateNext = new Date(reqDate.getTime() + 24 * 60 * 60 * 1000);
      const approvedLeaveForReq = await prisma.leaveRequest.findFirst({
        where: {
          employeeId: employee.id,
          status: "APPROVED",
          startDate: { lt: reqDateNext },
          endDate: { gte: reqDate },
        },
        include: { leaveType: { select: { name: true } } },
      });

      if (approvedLeaveForReq) {
        return res.status(400).json({
          message: `Forgot Punch request cannot be submitted for ${correction.date} because you were on approved leave (${approvedLeaveForReq.leaveType?.name || "Leave"}).`,
        });
      }

      if (
        ![
          "check-in",
          "check-out",
          "both",
          "time-edit",
        ].includes(correction.punchType)
      ) {
        return res.status(400).json({
          message: "Invalid punch type.",
        });
      }

      /*
      |--------------------------------------------------------------------------
      | VALIDATE REQUIRED TIMES
      |--------------------------------------------------------------------------
      */

      if (correction.punchType === "time-edit") {
        if (!correction.checkInTime && !correction.checkOutTime) {
          return res.status(400).json({
            message: "Please provide at least check-in time or check-out time for time edit.",
          });
        }
      } else {
        if (correction.punchType === "check-in" && !correction.checkInTime) {
          return res.status(400).json({
            message: "Check In time is required.",
          });
        }
        if (correction.punchType === "check-out" && !correction.checkOutTime) {
          return res.status(400).json({
            message: "Check Out time is required.",
          });
        }
        if (correction.punchType === "both" && (!correction.checkInTime || !correction.checkOutTime)) {
          return res.status(400).json({
            message: "Both Check In and Check Out times are required.",
          });
        }
      }

      /*
      |--------------------------------------------------------------------------
      | VALIDATE NO FUTURE DATES OR TIMES (FOR EMPLOYEE)
      |--------------------------------------------------------------------------
      */

      const nowKolkata = new Date();
      const partsNow = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(nowKolkata);
      const getPart = (type) => partsNow.find((p) => p.type === type)?.value;
      const todayKolkataDate = `${getPart("year")}-${getPart("month")}-${getPart("day")}`;
      const nowKolkataTime = `${getPart("hour")}:${getPart("minute")}`;

      // Check-in date cannot be in the future
      if (correction.date > todayKolkataDate) {
        return res.status(400).json({
          message: "Check-in requests for future dates cannot be created.",
        });
      }

      // Check-in time cannot be in the future if date is today
      if (correction.date === todayKolkataDate && correction.checkInTime && correction.checkInTime > nowKolkataTime) {
        return res.status(400).json({
          message: `Check-in time cannot be in the future (current time: ${nowKolkataTime}).`,
        });
      }

      // Check-out date cannot be in the future
      const outDateCheck =
        correction.isOvernight && correction.checkOutDate
          ? correction.checkOutDate
          : (correction.checkOutDate && correction.checkOutDate > correction.date
              ? correction.checkOutDate
              : correction.date);
      if (outDateCheck > todayKolkataDate) {
        return res.status(400).json({
          message: "Check-out requests for future dates cannot be created.",
        });
      }

      // Check-out time cannot be in the future if check-out date is today
      if (outDateCheck === todayKolkataDate && correction.checkOutTime && correction.checkOutTime > nowKolkataTime) {
        return res.status(400).json({
          message: `Check-out time cannot be in the future (current time: ${nowKolkataTime}).`,
        });
      }

      /*
      |--------------------------------------------------------------------------
      | CHECK IN TIME FORMAT
      |--------------------------------------------------------------------------
      */

      if (correction.checkInTime) {
        const checkIn = timeToDate(
          correction.date,
          correction.checkInTime,
        );

        if (!checkIn) {
          return res.status(400).json({
            message:
              "Invalid Check In time.",
          });
        }
      }

      /*
      |--------------------------------------------------------------------------
      | CHECK OUT TIME FORMAT
      |--------------------------------------------------------------------------
      */

      if (correction.checkOutTime) {
        const checkOut = timeToDate(
          correction.checkOutDate || correction.date,
          correction.checkOutTime,
        );

        if (!checkOut) {
          return res.status(400).json({
            message:
              "Invalid Check Out time.",
          });
        }
      }

      /*
      |--------------------------------------------------------------------------
      | CHECK TIME ORDER
      |--------------------------------------------------------------------------
      */

      if (
        correction.checkInTime &&
        correction.checkOutTime
      ) {
        const isOvernight = Boolean(
          correction.isOvernight ||
          (correction.checkOutDate && correction.date && correction.checkOutDate > correction.date)
        );

        let outDateStr = correction.date;
        if (isOvernight) {
          if (correction.checkOutDate && correction.checkOutDate > correction.date) {
            outDateStr = correction.checkOutDate;
          } else {
            const nextDay = new Date(`${correction.date}T12:00:00+05:30`);
            nextDay.setDate(nextDay.getDate() + 1);
            outDateStr = nextDay.toISOString().slice(0, 10);
          }
        }

        const checkIn = timeToDate(
          correction.date,
          correction.checkInTime,
        );

        const checkOut = timeToDate(
          outDateStr,
          correction.checkOutTime,
        );

        if (
          checkIn &&
          checkOut &&
          checkOut.getTime() <=
            checkIn.getTime()
        ) {
          return res.status(400).json({
            message:
              "Check Out time must be later than Check In time.",
          });
        }
      }
    }

    /*
    |--------------------------------------------------------------------------
    | CHECK EXISTING ATTENDANCE
    |--------------------------------------------------------------------------
    |
    | Pending request does NOT change attendance.
    |
    */

    let attendance = null;
    let forgotPunchCheckIn = null;
    let forgotPunchCheckOut = null;
    let pendingForgotPunchCheckIn = null;

    if (correction) {
      let requestedDate =
        getDateKey(correction.date);

      const attendanceRange =
        getAttendanceDayRange(
          requestedDate,
        );

      attendance =
        attendanceRange
          ? await prisma.attendance.findFirst({
              where: {
                employeeId: employee.id,

                date: {
                  gte: attendanceRange.start,

                  lt: new Date(
                    attendanceRange.end.getTime() +
                      1,
                  ),
                },
              },

              select: {
                id: true,
                checkIn: true,
                checkOut: true,
                checkInLatitude: true,
                checkInLongitude: true,
                checkOutLatitude: true,
                checkOutLongitude: true,
                note: true,
              },
            })
          : null;

      if (
        attendanceRange &&
        !attendance?.checkIn &&
        correction.punchType === "check-out"
      ) {
        attendance = await prisma.attendance.findFirst({
          where: {
            employeeId: employee.id,
            checkIn: {
              gte: attendanceRange.start,
              lte: attendanceRange.end,
            },
          },
          orderBy: { checkIn: "desc" },
          select: {
            checkIn: true,
            checkOut: true,
          },
        });
      }

      if (
        !attendance?.checkIn &&
        correction.punchType === "check-out"
      ) {
        const recentOpenAttendance = await prisma.attendance.findFirst({
          where: {
            employeeId: employee.id,
            checkIn: {
              gte: new Date(Date.now() - 48 * 60 * 60 * 1000),
              not: null,
            },
            checkOut: null,
          },
          orderBy: { checkIn: "desc" },
          select: {
            checkIn: true,
            checkOut: true,
          },
        });

        const checkInDate = getIndiaDateKey(recentOpenAttendance?.checkIn);
        if (checkInDate && checkInDate <= requestedDate) {
          const checkoutDate =
            correction.checkOutDate && correction.checkOutDate > checkInDate
              ? correction.checkOutDate
              : requestedDate;
          correction = {
            ...correction,
            date: checkInDate,
            checkOutDate: checkoutDate,
            isOvernight: checkoutDate > checkInDate,
          };
          requestedDate = checkInDate;
          attendance = recentOpenAttendance;
        }
      }

      if (
        correction.punchType === "check-out" ||
        correction.punchType === "check-in"
      ) {
        const existingCorrections = await prisma.employeeRequest.findMany({
          where: {
            employeeId: employee.id,
            type: "CORRECTION",
            status: { in: ["PENDING", "APPROVED"] },
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            subject: true,
            description: true,
            status: true,
          },
        });

        const parsedExistingCorrections = existingCorrections.map((request) => ({
          request,
          correction: parseCorrectionRequest(request.description),
        }));
        const isLocationApprovalRequest = (request, existingCorrection) => {
          const subject = String(request.subject || "").toLowerCase();
          const description = String(request.description || "").toLowerCase();
          return (
            subject.includes("approval") ||
            subject.includes("check in (ul)") ||
            description.includes("unassigned location") ||
            description.includes("outside assigned location") ||
            existingCorrection?.checkInLocationSource === "unassigned-location" ||
            existingCorrection?.checkOutLocationSource === "unassigned-location"
          );
        };

        if (correction.punchType === "check-out") {
          forgotPunchCheckIn = parsedExistingCorrections.find(({ request, correction: existingCorrection }) => {
            const isLocationApproval = isLocationApprovalRequest(request, existingCorrection);
            const subject = String(request.subject || "").toLowerCase();
            const description = String(request.description || "").toLowerCase();
            const isCheckInLocationApproval =
              isLocationApproval &&
              (subject.includes("check-in approval") ||
                subject.includes("check in (ul)") ||
                description.includes("unassigned location") ||
                description.includes("outside assigned location")) &&
              punchIncludes(existingCorrection || {}, "check-in");

            return (
              (!isLocationApproval || isCheckInLocationApproval) &&
              existingCorrection?.date === requestedDate &&
              existingCorrection.punchType !== "time-edit" &&
              punchIncludes(existingCorrection, "check-in") &&
              Boolean(existingCorrection.checkInTime)
            );
          }) || null;
          if (forgotPunchCheckIn?.request.status === "PENDING") {
            pendingForgotPunchCheckIn = forgotPunchCheckIn;
          }
        } else {
          forgotPunchCheckOut = parsedExistingCorrections.find(({ request, correction: existingCorrection }) =>
            isLocationApprovalRequest(request, existingCorrection) &&
            existingCorrection?.date === requestedDate &&
            existingCorrection.punchType === "check-out" &&
            Boolean(existingCorrection.checkOutTime)
          ) || null;
        }
      }

      const requestsCheckIn =
        punchIncludes(
          correction,
          "check-in",
        );

      const requestsCheckOut =
        punchIncludes(
          correction,
          "check-out",
        );

      // Only block already completed punch for forgot-punch (not time-edit)
      if (correction.punchType !== "time-edit") {
        if (
          requestsCheckIn &&
          attendance?.checkIn
        ) {
          return res.status(409).json({
            message:
              "Check In is already completed for this date.",
          });
        }

        // If requesting check-in for today, verify that previous attendance is completed
        const requestedDateKey = getDateKey(correction.date);
        const todayDateKey = getDateKey(new Date());

        if (requestsCheckIn && requestedDateKey === todayDateKey) {
          const lastAttendance = await prisma.attendance.findFirst({
            where: {
              employeeId: employee.id,
              date: { lt: new Date(todayDateKey + "T00:00:00+05:30") },
            },
            orderBy: { date: "desc" },
          });

          if (lastAttendance && lastAttendance.checkIn && !lastAttendance.checkOut) {
            const unclosedDateKey = getDateKey(lastAttendance.date);
            // Check if there is a pending or approved correction request for this checkout
            const existingRequests = await prisma.employeeRequest.findMany({
              where: {
                employeeId: employee.id,
                type: "CORRECTION",
              },
              orderBy: { createdAt: "desc" },
            });
            const hasPendingOrApproved = existingRequests.some((req) => {
              if (!req.description) return false;
              const matchesDate =
                req.description.includes(`"date":"${unclosedDateKey}"`) ||
                req.description.includes(unclosedDateKey);
              const matchesCheckout =
                req.description.includes(`"punchType":"check-out"`) ||
                req.description.includes(`"punchType":"both"`) ||
                req.description.includes("check-out") ||
                req.description.includes("Check Out");
              return matchesDate && matchesCheckout && (req.status === "PENDING" || req.status === "APPROVED");
            });

            if (!hasPendingOrApproved) {
              return res.status(400).json({
                message: `Check-in for today is disabled. You have an uncompleted check-in from ${unclosedDateKey}. Please complete that day's check-out first.`,
              });
            }
          }
        }

        if (
          requestsCheckOut &&
          attendance?.checkOut
        ) {
          return res.status(409).json({
            message:
              "Check Out is already completed for this date.",
          });
        }

        const isOvernightShift = Boolean(
          correction.isOvernight ||
          (correction.checkOutDate && correction.date && correction.checkOutDate > correction.date)
        );

        // If requesting only check-out, user MUST already have an existing Check In record
        if (correction.punchType === "check-out") {
          if ((!attendance || !attendance.checkIn) && !forgotPunchCheckIn) {
            return res.status(400).json({
              message: "Cannot request Check Out without an existing Check In. Please select 'Check In' or 'Check In + Check Out'.",
            });
          }
          const existingCheckInTime = attendance?.checkIn
            ? new Date(attendance.checkIn).toLocaleTimeString("en-GB", {
                timeZone: "Asia/Kolkata",
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              })
            : forgotPunchCheckIn.correction.checkInTime;
          if (!isOvernightShift && correction.checkOutTime && correction.checkOutTime <= existingCheckInTime) {
            return res.status(400).json({
              message: `Check-out time (${formatTime12h(correction.checkOutTime)}) cannot be earlier than or equal to Check-in time (${formatTime12h(existingCheckInTime)}) on the same date. For overnight shifts ending the next day, please confirm overnight shift.`,
            });
          }
        }

        if (correction.punchType === "both") {
          if (!isOvernightShift && correction.checkInTime && correction.checkOutTime && correction.checkOutTime <= correction.checkInTime) {
            return res.status(400).json({
              message: `Check-out time (${formatTime12h(correction.checkOutTime)}) must be greater than check-in time (${formatTime12h(correction.checkInTime)}) on the same date. For overnight shifts ending the next day, please confirm overnight shift.`,
            });
          }
        }
      } else {
        // In time-edit mode: if providing only check-out time without check-in time, existing record must have checkIn
        if (!correction.checkInTime && correction.checkOutTime && (!attendance || !attendance.checkIn)) {
          return res.status(400).json({
            message: "Cannot set Check Out time without a Check In record. Please provide both Check In and Check Out times.",
          });
        }
        const effectiveIn = correction.checkInTime || (attendance?.checkIn ? new Date(attendance.checkIn).toLocaleTimeString("en-GB", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }) : null);
        const effectiveOut = correction.checkOutTime || (attendance?.checkOut ? new Date(attendance.checkOut).toLocaleTimeString("en-GB", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }) : null);
        const isOvernightShift = Boolean(
          correction.isOvernight ||
          (correction.checkOutDate && correction.date && correction.checkOutDate > correction.date)
        );
        if (!isOvernightShift && effectiveIn && effectiveOut && effectiveOut <= effectiveIn) {
          return res.status(400).json({
            message: `Check-out time (${formatTime12h(effectiveOut)}) must be greater than check-in time (${formatTime12h(effectiveIn)}) on the same date. For overnight shifts ending the next day, please confirm overnight shift.`,
          });
        }
      }
    }

    /*
    |--------------------------------------------------------------------------
    | DUPLICATE CHECK
    |--------------------------------------------------------------------------
    */

    if (correction) {
      const existingRequests =
        await prisma.employeeRequest.findMany({
          where: {
            employeeId: employee.id,

            type: "CORRECTION",

            status: {
              in: [
                "PENDING",
                "APPROVED",
              ],
            },
          },

          select: {
            id: true,
            description: true,
            status: true,
          },
        });

      const requestedDate =
        getDateKey(correction.date);

      const duplicate =
        existingRequests.find(
          (existing) => {
            const existingCorrection =
              parseCorrectionRequest(
                existing.description,
              );

            if (!existingCorrection) {
              return false;
            }

            return (
              getDateKey(
                existingCorrection.date,
              ) === requestedDate &&
              (
                (
                  punchIncludes(
                    existingCorrection,
                    "check-in",
                  ) &&
                  punchIncludes(
                    correction,
                    "check-in",
                  )
                ) ||
                (
                  punchIncludes(
                    existingCorrection,
                    "check-out",
                  ) &&
                  punchIncludes(
                    correction,
                    "check-out",
                  )
                )
              )
            );
          },
        );

      if (duplicate) {
        if (correction.punchType === "time-edit" && duplicate.status === "PENDING") {
          const existingCorrection = parseCorrectionRequest(duplicate.description) || {};
          const timeEditPunchType = correction.timeEditPunchType || (correction.checkInTime && !correction.checkOutTime ? "check-in" : correction.checkOutTime && !correction.checkInTime ? "check-out" : "both");
          const isCheckInOnly = timeEditPunchType === "check-in";
          const isCheckOutOnly = timeEditPunchType === "check-out";
          const isBoth = !isCheckInOnly && !isCheckOutOnly;

          const updatedCorrection = {
            ...existingCorrection,
            ...correction,
            checkInLatitude: correction.checkInLatitude ?? existingCorrection.checkInLatitude ?? null,
            checkInLongitude: correction.checkInLongitude ?? existingCorrection.checkInLongitude ?? null,
            checkInLocationSource: existingCorrection.checkInLocationSource || correction.checkInLocationSource || null,
            checkOutLatitude: correction.checkOutLatitude ?? existingCorrection.checkOutLatitude ?? null,
            checkOutLongitude: correction.checkOutLongitude ?? existingCorrection.checkOutLongitude ?? null,
            checkOutLocationSource: existingCorrection.checkOutLocationSource || correction.checkOutLocationSource || null,
            checkInDistance: existingCorrection.checkInDistance || correction.checkInDistance || null,
            checkOutDistance: existingCorrection.checkOutDistance || correction.checkOutDistance || null,
            checkInLocation: existingCorrection.checkInLocation || correction.checkInLocation || null,
            checkOutLocation: existingCorrection.checkOutLocation || correction.checkOutLocation || null,
            isTimeEdit: true,
            timeEditPunchType,
            checkInTime: (isCheckInOnly || isBoth) ? (correction.checkInTime || existingCorrection.checkInTime) : (existingCorrection.checkInTime || null),
            checkOutTime: (isCheckOutOnly || isBoth) ? (correction.checkOutTime || existingCorrection.checkOutTime) : (existingCorrection.checkOutTime || null),
            originalCheckInTime: (isCheckInOnly || isBoth) ? (existingCorrection.originalCheckInTime || existingCorrection.checkInTime || correction.originalCheckInTime || null) : null,
            originalCheckOutTime: (isCheckOutOnly || isBoth) ? (existingCorrection.originalCheckOutTime || existingCorrection.checkOutTime || correction.originalCheckOutTime || null) : null,
          };

          const isExistingULCheckIn =
            existingCorrection.checkInLocationSource === "unassigned-location" ||
            duplicate.subject?.toLowerCase().includes("ul check in") ||
            (existingCorrection.checkInLatitude != null && existingCorrection.checkInLocationSource !== "forgot-punch");

          const isExistingULCheckOut =
            existingCorrection.checkOutLocationSource === "unassigned-location" ||
            duplicate.subject?.toLowerCase().includes("ul check out") ||
            (existingCorrection.checkOutLatitude != null && existingCorrection.checkOutLocationSource !== "forgot-punch");

          // Preserve original UL check-in / check-out reason
          const prevDescReadable = String(duplicate.description || "").split("[ATTENDANCE_CORRECTION]")[0].trim();
          const prevMatchReason = prevDescReadable.match(/(?:Check-In Reason|Checkin Reason|Reason)\s*:\s*([^\r\n|]+)/i)?.[1]?.trim() || "";
          let originalCheckInReason =
            existingCorrection.checkInReason ||
            (existingCorrection.punchType === "check-in" || isExistingULCheckIn ? existingCorrection.reason : "") ||
            prevMatchReason ||
            "";

          if (!originalCheckInReason && existingCorrection.attendanceId) {
            try {
              const attRecord = await prisma.attendance.findUnique({
                where: { id: existingCorrection.attendanceId },
                select: { note: true },
              });
              if (attRecord?.note) {
                const attMatch = attRecord.note.match(/(?:Check-In Reason|Reason)\s*:\s*([^\r\n|]+)/i)?.[1]?.trim();
                if (attMatch && !/^(?:unassigned location|outside assigned location|pending admin)/i.test(attMatch)) {
                  originalCheckInReason = attMatch;
                }
              }
            } catch {}
          }

          const originalCheckOutReason =
            existingCorrection.checkOutReason ||
            (existingCorrection.punchType === "check-out" || isExistingULCheckOut ? existingCorrection.reason : "") ||
            "";

          const timeEditReason = correction.reason || correction.timeEditReason || "";

          updatedCorrection.checkInReason = originalCheckInReason || existingCorrection.checkInReason || null;
          updatedCorrection.checkOutReason = originalCheckOutReason || existingCorrection.checkOutReason || null;
          updatedCorrection.timeEditReason = timeEditReason || null;
          updatedCorrection.reason = originalCheckInReason || timeEditReason || existingCorrection.reason || "";

          let updatedSubject = "";
          if (isExistingULCheckIn && isCheckInOnly) {
            updatedSubject = `UL Check In + Time Edit (${requestedDate})`;
          } else if (isExistingULCheckOut && isCheckOutOnly) {
            updatedSubject = `UL Check Out + Time Edit (${requestedDate})`;
          } else if (isExistingULCheckIn && isBoth) {
            updatedSubject = `UL Check In + Time Edit (${requestedDate})`;
          } else {
            const typeLabel = isCheckInOnly ? " (Check In)" : isCheckOutOnly ? " (Check Out)" : "";
            updatedSubject = `Time Edit Request - ${requestedDate}${typeLabel}`;
          }

          updatedCorrection.isULCheckIn = isExistingULCheckIn;
          updatedCorrection.isULCheckOut = isExistingULCheckOut;
          if (isExistingULCheckIn) {
            updatedCorrection.checkInLocationSource = "unassigned-location";
          }
          if (isExistingULCheckOut) {
            updatedCorrection.checkOutLocationSource = "unassigned-location";
          }

          const timeNote = [
            (isCheckInOnly || isBoth) && updatedCorrection.checkInTime ? `check-in ${updatedCorrection.checkInTime}` : null,
            (isCheckOutOnly || isBoth) && updatedCorrection.checkOutTime ? `check-out ${updatedCorrection.checkOutTime}` : null,
          ].filter(Boolean).join(" and ");

          const noteSections = [];
          if (originalCheckInReason) {
            noteSections.push(`Check-In Reason: ${originalCheckInReason}`);
          }
          if (originalCheckOutReason) {
            noteSections.push(`Check-Out Reason: ${originalCheckOutReason}`);
          }
          if (timeEditReason) {
            noteSections.push(`Time Edit Reason: ${timeEditReason}`);
          }
          const notesJoined = noteSections.length > 0 ? noteSections.join("\n\n") : "";

          const updatedDescription = notesJoined ? `${notesJoined}\n\n[ATTENDANCE_CORRECTION]${JSON.stringify(updatedCorrection)}` : `[ATTENDANCE_CORRECTION]${JSON.stringify(updatedCorrection)}`;

          const updatedReq = await prisma.employeeRequest.update({
            where: { id: duplicate.id },
            data: {
              subject: updatedSubject,
              description: updatedDescription,
            },
          });

          return res.json({
            message: "Pending request updated with your Time Edit changes.",
            request: updatedReq,
            autoApproved: false,
          });
        }

        if (correction.punchType === "time-edit" && duplicate.status === "APPROVED") {
          const existingCorrection = parseCorrectionRequest(duplicate.description) || {};
          const isExistingTimeEdit = existingCorrection.isTimeEdit || existingCorrection.punchType === "time-edit";
          if (!isExistingTimeEdit) {
            // Allow proceeding to create the time-edit request
          } else {
            return res.status(409).json({
              message: "A Time Edit request has already been submitted for this date.",
              requestId: duplicate.id,
              status: duplicate.status,
            });
          }
        } else {
          return res.status(409).json({
            message:
              "A Forgot Punch request already exists for this date and punch type.",
            requestId: duplicate.id,
            status: duplicate.status,
          });
        }
      }
    }

    if (
      correction?.punchType === "check-out" &&
      !attendance?.checkIn &&
      forgotPunchCheckIn?.request.status === "APPROVED"
    ) {
      correction = {
        ...correction,
        punchType: "both",
        checkInTime: forgotPunchCheckIn.correction.checkInTime,
      };
    }

    /*
    |--------------------------------------------------------------------------
    | CREATE REQUEST
    |--------------------------------------------------------------------------
    |
    | IMPORTANT:
    |
    | DO NOT CHANGE ATTENDANCE HERE.
    |
    | Attendance is changed only after ADMIN approval.
    |
    */

    if (correction && parsed.data.type === "CORRECTION" && attendance) {
      if (!correction.attendanceId && attendance.id) {
        correction.attendanceId = attendance.id;
      }
      if (correction.checkInLatitude == null && attendance.checkInLatitude != null) {
        correction.checkInLatitude = attendance.checkInLatitude;
      }
      if (correction.checkInLongitude == null && attendance.checkInLongitude != null) {
        correction.checkInLongitude = attendance.checkInLongitude;
      }
      if (correction.checkOutLatitude == null && attendance.checkOutLatitude != null) {
        correction.checkOutLatitude = attendance.checkOutLatitude;
      }
      if (correction.checkOutLongitude == null && attendance.checkOutLongitude != null) {
        correction.checkOutLongitude = attendance.checkOutLongitude;
      }
      if (!correction.checkInReason && attendance.note) {
        const match = attendance.note.match(/(?:Check-In Reason|Checkin Reason|Reason)\s*:\s*([^.\r\n|]+)/i)?.[1]?.trim();
        if (match && !/^(?:unassigned location|outside assigned location|pending admin)/i.test(match)) {
          correction.checkInReason = match;
        }
      }
      
      if (correction.punchType === "time-edit") {
        correction.originalCheckInTime = attendance.checkIn
          ? new Date(attendance.checkIn).toLocaleTimeString("en-GB", {
              timeZone: "Asia/Kolkata",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            })
          : null;
        correction.originalCheckOutTime = attendance.checkOut
          ? new Date(attendance.checkOut).toLocaleTimeString("en-GB", {
              timeZone: "Asia/Kolkata",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            })
          : null;
      }
      if (!correction.checkInTime && attendance.checkIn) {
        correction.checkInTime = new Date(attendance.checkIn).toLocaleTimeString("en-GB", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });
      }
      if (!correction.checkOutTime && attendance.checkOut) {
        correction.checkOutTime = new Date(attendance.checkOut).toLocaleTimeString("en-GB", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });
      }
    }

    const finalDescription =
      correction && parsed.data.type === "CORRECTION"
        ? buildCorrectionDescription(correction)
        : parsed.data.description || "";

    const isAdminUser = req.user && req.user.role === "ADMIN";

    if (
      !isAdminUser &&
      correction?.punchType === "check-in" &&
      forgotPunchCheckOut
    ) {
      const previousCorrection = forgotPunchCheckOut.correction;
      const combinedCorrection = {
        ...previousCorrection,
        punchType: "both",
        checkInTime: correction.checkInTime,
        checkOutTime: previousCorrection.checkOutTime,
        checkInReason: correction.checkInReason || correction.reason || null,
        checkOutReason:
          previousCorrection.checkOutReason || previousCorrection.reason || null,
        checkInLocation: correction.checkInLocation || null,
        checkOutLocation: previousCorrection.checkOutLocation || null,
        checkInLocationSource: "forgot-punch",
        checkOutLocationSource: "unassigned-location",
        checkInLatitude: correction.checkInLatitude ?? null,
        checkInLongitude: correction.checkInLongitude ?? null,
        checkOutLatitude: previousCorrection.checkOutLatitude ?? null,
        checkOutLongitude: previousCorrection.checkOutLongitude ?? null,
        reason: correction.reason || previousCorrection.reason || "",
        attendanceId: previousCorrection.attendanceId || correction.attendanceId,
      };
      const updatedRequest = await prisma.employeeRequest.update({
        where: { id: forgotPunchCheckOut.request.id },
        data: {
          ...(forgotPunchCheckOut.request.status === "APPROVED" && {
            status: "PENDING",
            reviewNote: null,
            reviewedById: null,
            reviewedAt: null,
          }),
          subject: `Forgot Check In + UL Check Out (${combinedCorrection.date})`,
          description: buildCorrectionDescription(combinedCorrection),
        },
      });

      return res.json({
        message:
          "Check-In added to your location approval request. Both punches will be reviewed together.",
        request: updatedRequest,
        autoApproved: false,
      });
    }

    if (
      !isAdminUser &&
      correction?.punchType === "check-out" &&
      forgotPunchCheckIn
    ) {
      const previousCorrection = forgotPunchCheckIn.correction;
      const isLocationApprovalRequest =
        String(forgotPunchCheckIn.request.subject || "")
          .toLowerCase()
          .includes("approval") ||
        String(forgotPunchCheckIn.request.subject || "")
          .toLowerCase()
          .includes("check in (ul)") ||
        String(forgotPunchCheckIn.request.description || "")
          .toLowerCase()
          .includes("unassigned location") ||
        String(forgotPunchCheckIn.request.description || "")
          .toLowerCase()
          .includes("outside assigned location");
      const combinedCorrection = {
        ...previousCorrection,
        punchType: "both",
        checkOutDate: correction.checkOutDate || correction.date,
        checkOutTime: correction.checkOutTime,
        checkOutLocation: correction.checkOutLocation || null,
        checkOutLatitude:
          correction.checkOutLatitude ?? previousCorrection.checkOutLatitude ?? null,
        checkOutLongitude:
          correction.checkOutLongitude ??
          previousCorrection.checkOutLongitude ??
          null,
        checkOutDistance:
          correction.checkOutDistance || previousCorrection.checkOutDistance || null,
        isOvernight: Boolean(correction.isOvernight),
        checkInReason:
          previousCorrection.checkInReason || previousCorrection.reason || null,
        checkOutReason:
          correction.checkOutReason || correction.reason || null,
        checkInLocationSource:
          previousCorrection.checkInLocationSource ||
          (previousCorrection.checkInLatitude != null
            ? "unassigned-location"
            : "forgot-punch"),
        checkOutLocationSource: "forgot-punch",
        reason: correction.reason || previousCorrection.reason || "",
      };
      const updatedRequest = await prisma.employeeRequest.update({
        where: { id: forgotPunchCheckIn.request.id },
        data: {
          ...(forgotPunchCheckIn.request.status === "APPROVED" && {
            status: "PENDING",
            reviewNote: null,
            reviewedById: null,
            reviewedAt: null,
          }),
          subject: isLocationApprovalRequest
            ? `UL Check In + Forgot Check Out (${combinedCorrection.date})`
            : `Check In + Check Out by Forgot Punch (${combinedCorrection.date})`,
          description: buildCorrectionDescription(combinedCorrection),
        },
      });

      return res.json({
        message: isLocationApprovalRequest
          ? "Check-Out added to your location approval request. Both punches will be reviewed together."
          : "Check-Out added to your pending Forgot Punch request.",
        request: updatedRequest,
        autoApproved: false,
      });
    }

    const isOvernightCorrection = Boolean(
      correction &&
      (correction.isOvernight ||
        (correction.checkOutDate && correction.date && correction.checkOutDate > correction.date))
    );

    // Auto-approve only if request is submitted by ADMIN (employee requests require admin approval)
    const shouldAutoApprove = isAdminUser;

    let createdRequest = await prisma.employeeRequest.create({
      data: {
        employeeId: employee.id,
        type: parsed.data.type,
        subject: parsed.data.subject,
        description: finalDescription,
        status: shouldAutoApprove ? "APPROVED" : "PENDING",
        ...(shouldAutoApprove && {
          reviewNote: isAdminUser
            ? "Auto-approved (Admin request does not require approval)."
            : "Auto-approved (Overnight duty request does not require approval).",
          reviewedById: req.user.id,
          reviewedAt: new Date(),
        }),
      },
    });

    // Trigger shortage/out-of-stock email alert (immediate for Emergency, 6 PM digest for Normal/Urgent)
    if (parsed.data.type === "EQUIPMENT") {
      const { adminOrderEmails, notifyViewInventoryOrder } = readOrderEmailSettings();
      if (notifyViewInventoryOrder !== false && adminOrderEmails.length > 0) {
        const baseUrl = `${req.protocol}://${req.get("host")}`;
        sendAdminOrderEmail({
          adminOrderEmails,
          requestId: createdRequest.id,
          employeeName: req.user.fullName || employee.employeeCode,
          employeeEmail: req.user.email,
          subject: parsed.data.subject,
          description: finalDescription,
          baseUrl,
        });
      }
    }
    let emailError = null;
    if (parsed.data.type === "EQUIPMENT" && finalDescription) {
      try {
        const actionMatch = finalDescription.match(/Action Type:\s*([^\n\r|]+)/i);
        const action = actionMatch ? actionMatch[1].trim().toUpperCase() : "TAKING";
        const urgencyMatch = finalDescription.match(/Urgency Level:\s*([^\n\r|]+)/i);
        const urgency = urgencyMatch ? urgencyMatch[1].trim() : "Normal";
        const requestedItems = extractRequestedItems(finalDescription);
        console.log(`📦 [Requests] POST EQUIPMENT id=${createdRequest.id} action=${action} urgency=${urgency} items=${requestedItems.length}`);
        if (action.includes("TAKING") || action.includes("TAKE")) {
          const shortItems = [];

          for (const itm of requestedItems) {
            const invItem = await findInventoryItemForTarget(itm.code, itm.name, itm.id);
            if (!invItem) {
              console.log(`⚠️ [Requests] Inventory item not found for code=${itm.code} name=${itm.name}`);
              continue;
            }
            const currentPhysicalStock = Number(invItem.quantity) || 0;
            const reservedStock = await computeReservedStockForItem(invItem, createdRequest.id);
            const availableQty = Math.max(0, currentPhysicalStock - reservedStock);
            console.log(`📊 [Requests] Item "${invItem.name || itm.code}": requested=${itm.quantity}, physical=${currentPhysicalStock}, reserved=${reservedStock}, available=${availableQty}`);
            if (availableQty < itm.quantity) {
              shortItems.push({
                inventoryItemId: invItem.id,
                name: invItem.name || itm.name || itm.code,
                requestedQty: itm.quantity,
                availableQty,
                shortageQty: itm.quantity - availableQty,
                unit: invItem.unit || itm.unit || "Nos",
              });
            }
          }

          if (shortItems.length > 0) {
            console.log(`📧 [Requests] Triggering handleShortageEmailOnRequest for ${shortItems.length} short item(s), urgency=${urgency}`);
            const emailRes = await handleShortageEmailOnRequest({
              requestId: createdRequest.id,
              requestedBy: req.user?.fullName || req.user?.email || "Employee",
              requestedByEmail: req.user?.email || null,
              urgency,
              shortItems,
            });
            if (emailRes && emailRes.success === false && !emailRes.skipped) {
              emailError = emailRes.error || "Failed to send shortage email.";
            }
          } else {
            console.log(`✅ [Requests] No short items for request id=${createdRequest.id}`);
          }
        }
      } catch (shortageErr) {
        console.warn("⚠️ Shortage email trigger error:", shortageErr);
        emailError = shortageErr?.message || "Shortage email trigger error.";
      }
    }

    // If Admin OR Overnight Duty submits a CORRECTION (Forgot Punch / Time Edit), automatically update attendance immediately
    if (shouldAutoApprove && correction && parsed.data.type === "CORRECTION") {
      try {
        const dateKey = getDateKey(correction.date);
        const attendanceRange = dateKey ? getAttendanceDayRange(dateKey) : null;
        if (attendanceRange) {
          const requestedCheckIn = correction.checkInTime ? timeToDate(dateKey, correction.checkInTime) : null;
          let checkOutDateKey = (correction.checkOutDate ? getDateKey(correction.checkOutDate) : null) || dateKey;
          if (!correction.checkOutDate && isOvernightCorrection) {
            const nextDate = new Date(`${dateKey}T12:00:00+05:30`);
            nextDate.setDate(nextDate.getDate() + 1);
            checkOutDateKey = nextDate.toISOString().slice(0, 10);
          }
          const requestedCheckOut = correction.checkOutTime ? timeToDate(checkOutDateKey, correction.checkOutTime) : null;

          const existingAttendance = await prisma.attendance.findFirst({
            where: {
              employeeId: employee.id,
              date: {
                gte: attendanceRange.start,
                lt: attendanceRange.end,
              },
            },
            orderBy: { date: "asc" },
          });

          let finalCheckIn = existingAttendance?.checkIn || null;
          let finalCheckOut = existingAttendance?.checkOut || null;

          if (correction.punchType === "check-in" || correction.punchType === "both" || correction.punchType === "time-edit") {
            if (requestedCheckIn) finalCheckIn = requestedCheckIn;
          }
          if (correction.punchType === "check-out" || correction.punchType === "both" || correction.punchType === "time-edit") {
            if (requestedCheckOut) finalCheckOut = requestedCheckOut;
          }

          const workedHours = calculateWorkedHours(finalCheckIn, finalCheckOut);
          const isHolOrSun = Boolean(attendanceRange.start && new Date(attendanceRange.start).getDay() === 0);
          const overtimeHours = calculateOvertimeHours(workedHours, isHolOrSun);

          const overnightShiftDetail = Boolean(isOvernightCorrection || checkOutDateKey > dateKey)
            ? ` (Overnight shift: In on ${dateKey}, Out on ${checkOutDateKey})`
            : "";

          const autoNoteReason = isAdminUser
            ? `Admin Forgot Punch auto-approved. Reason: ${correction.reason || "Forgot Punch request."}${overnightShiftDetail}`
            : `Overnight duty manual attendance auto-approved. Reason: ${correction.reason || "Overnight shift."}${overnightShiftDetail}`;

          if (existingAttendance) {
            await prisma.attendance.update({
              where: { id: existingAttendance.id },
              data: {
                checkIn: finalCheckIn,
                checkOut: finalCheckOut,
                workedHours,
                overtimeHours,
                status: "PRESENT",
                note: [
                  existingAttendance.note ? existingAttendance.note.replace(/\.?\s*Pending admin approval\.?/gi, ". Approved by admin.") : "",
                  autoNoteReason,
                ].filter(Boolean).join(" "),
              },
            });
          } else {
            await prisma.attendance.create({
              data: {
                employeeId: employee.id,
                date: attendanceRange.start,
                checkIn: finalCheckIn,
                checkOut: finalCheckOut,
                workedHours,
                overtimeHours,
                status: "PRESENT",
                note: autoNoteReason,
              },
            });
          }
        }
      } catch (attErr) {
        console.warn("⚠️ Failed to auto-apply attendance for correction:", attErr);
      }
    }

    // If this is a project-related equipment request, project product is added only after employee clicks "Item Found"
    if (parsed.data.type === "EQUIPMENT") {
      if (isAdminUser) {
        try {
          const finalReviewNote = await handleInventoryStockUpdate(createdRequest, "Admin equipment request auto-approved.");
          if (finalReviewNote) {
            createdRequest = await prisma.employeeRequest.update({
              where: { id: createdRequest.id },
              data: { reviewNote: finalReviewNote.slice(0, 4000) },
            });
          }
        } catch (invErr) {
          console.warn("⚠️ handleInventoryStockUpdate on admin request error:", invErr);
        }
      }
    }

    console.log(
      "✅ REQUEST CREATED:",
      createdRequest.id,
      shouldAutoApprove ? "(AUTO-APPROVED)" : "(PENDING)"
    );

    return res.status(201).json({
      message: shouldAutoApprove
        ? (isOvernightCorrection
            ? "Overnight duty attendance recorded directly (no approval required)."
            : "Request submitted and auto-approved.")
        : "Request submitted successfully.",
      request: createdRequest,
      autoApproved: shouldAutoApprove,
    });
  } catch (error) {
    console.error(
      "❌ CREATE REQUEST ERROR:",
      error,
    );

    return res.status(500).json({
      message:
        error?.message ||
        "Failed to submit request.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| ADMIN - GET ALL REQUESTS
|--------------------------------------------------------------------------
|
| GET /api/requests
|
| ADMIN ONLY / MODULE PERMISSION
|
|--------------------------------------------------------------------------
*/

router.get(
  "/",
  checkRolePermission([
    "approvals-forgot-punch", "approvals-tools-inventory", "approvals-tools", "requests", "approvals", "attendance", "attendance-management",
    "inventory", "view-inventory", "inventory-in", "inventory-out", "general-consumables", "requests-tools-inventory"
  ]),

  async (req, res) => {
    try {
      const { status, employeeId, type, date } = req.query;

      const where = {};

      if (employeeId) {
        where.employeeId = String(employeeId);
      }

      if (
        status &&
        [
          "PENDING",
          "APPROVED",
          "REJECTED",
        ].includes(status)
      ) {
        where.status = status;
      }

      if (type) {
        const requestType = String(type).toUpperCase();
        if (
          ![
            "ONBOARDING",
            "GENERAL",
            "DOCUMENT",
            "EQUIPMENT",
            "CORRECTION",
            "OTHER",
          ].includes(requestType)
        ) {
          return res.status(400).json({ message: "Invalid request type." });
        }
        where.type = requestType;
      }

      if (date) {
        const dateKey = String(date);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
          return res.status(400).json({ message: "Date must use YYYY-MM-DD format." });
        }
        where.AND = [
          {
            OR: [
              { description: { contains: dateKey } },
              { subject: { contains: dateKey } },
            ],
          },
        ];
      }

      const requests =
        await prisma.employeeRequest.findMany({
          where,

          include: {
            reviewedBy: {
              select: {
                fullName: true,
                email: true,
              },
            },
            employee: {
              include: {
                user: {
                  select: {
                    fullName: true,
                    email: true,
                    role: true,
                  },
                },
              },
            },
          },

          orderBy: {
            createdAt: "desc",
          },
          take: Math.min(Number(req.query.limit) || 200, 500),
        });

      const visibleRequests = requests.filter(
        (r) =>
          !(
            r.type === "CORRECTION" &&
            (r.employee?.user?.role === "ADMIN" ||
              String(r.reviewNote || "").includes("Auto-approved (Admin request"))
          )
      );

      const result = await Promise.all(
        visibleRequests.map(async (request) => {
          const notification =
            request.type === "CORRECTION"
              ? await formatCorrectionNotification(
                  request.description,
                  request.employee?.id || request.employeeId,
                  request.status,
                )
              : null;

          return {
            id: request.id,

            type: request.type,

            subject:
              request.subject ||
              notification?.subject,

            description: request.description,

            notification,

            checkInLatitude: notification?.checkInLatitude ?? null,
            checkInLongitude: notification?.checkInLongitude ?? null,
            checkOutLatitude: notification?.checkOutLatitude ?? null,
            checkOutLongitude: notification?.checkOutLongitude ?? null,

            status: request.status,

            reviewNote:
              request.reviewNote,

            reviewedAt:
              request.reviewedAt,

            reviewedBy:
              request.reviewedBy?.fullName || null,

            createdAt:
              request.createdAt,

            employee: {
              id: request.employee?.id || null,

              employeeCode:
                request.employee
                  ?.employeeCode || "",

              fullName:
                request.employee?.user
                  ?.fullName ||
                "Unknown Employee",

              email:
                request.employee?.user
                  ?.email || "",

              onboardingStatus:
                request.employee
                  ?.onboardingStatus || null,
            },
          };
        }),
      );

      return res.json({
        requests: result,
      });
    } catch (error) {
      console.error(
        "❌ GET /requests:",
        error,
      );

      return res.status(500).json({
        message:
          "Failed to load requests.",
      });
    }
  },
);

/*
|--------------------------------------------------------------------------
| ADMIN - EMPLOYEE PROFILE
|--------------------------------------------------------------------------
|
| GET /api/requests/:id/profile
|
|--------------------------------------------------------------------------
*/

router.get(
  "/:id/profile",
  checkRolePermission(["approvals-forgot-punch", "requests", "approvals"]),

  async (req, res) => {
    try {
      const request =
        await prisma.employeeRequest.findUnique({
          where: {
            id: req.params.id,
          },

          include: {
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
        });

      if (!request) {
        return res.status(404).json({
          message: "Request not found.",
        });
      }

      return res.json({
        profile:
          request.employee,

        request: {
          id: request.id,

          type: request.type,

          status: request.status,
        },
      });
    } catch (error) {
      console.error(
        "❌ GET REQUEST PROFILE:",
        error,
      );

      return res.status(500).json({
        message:
          "Failed to load profile.",
      });
    }
  },
);

/*
|--------------------------------------------------------------------------
| ADMIN - REVIEW REQUEST
|--------------------------------------------------------------------------
*/

async function normalizeProductCategory(rawCategory) {
  if (!rawCategory) return "General / Consumables";
  const cat = rawCategory.trim();
  const lower = cat.toLowerCase();

  try {
    const rootCategories = await prisma.inventoryCategory.findMany({
      where: { OR: [{ parentId: null }, { level: 1 }] },
      select: { name: true },
    });
    if (rootCategories && rootCategories.length > 0) {
      const matched = rootCategories.find(
        (rc) => rc.name.toLowerCase() === lower || rc.name.toLowerCase().includes(lower) || lower.includes(rc.name.toLowerCase())
      );
      if (matched) return matched.name;
    }
  } catch (err) {
    console.warn("Could not query root inventory categories:", err);
  }

  return cat;
}

async function findInventoryItemForTarget(code, name, id = null) {
  const cleanCode = code ? String(code).trim() : "";
  const cleanName = name ? String(name).trim() : "";
  const cleanId = id ? String(id).trim() : "";

  if (!cleanCode && !cleanName && !cleanId) return null;

  // 1. Direct ID lookup if cleanId looks like a uuid
  if (cleanId) {
    try {
      const itemById = await prisma.inventoryItem.findUnique({
        where: { id: cleanId },
      });
      if (itemById) return itemById;
    } catch {}
  }

  // 2. Exact match by code, sku, or name
  try {
    const item = await prisma.inventoryItem.findFirst({
      where: {
        OR: [
          ...(cleanCode ? [{ code: { equals: cleanCode } }, { sku: { equals: cleanCode } }, { name: { equals: cleanCode } }] : []),
          ...(cleanName ? [{ name: { equals: cleanName } }, { code: { equals: cleanName } }] : []),
        ],
      },
    });
    if (item) return item;
  } catch (err) {
    console.warn("⚠️ findInventoryItemForTarget exact match error:", err);
  }

  // 3. Fallback: Case-insensitive / substring match
  try {
    const allItems = await prisma.inventoryItem.findMany({
      select: { id: true, name: true, code: true, sku: true, quantity: true, unit: true, category: true },
    });
    const lowerCode = cleanCode.toLowerCase();
    const lowerName = cleanName.toLowerCase();

    for (const it of allItems) {
      const itCode = (it.code || "").toLowerCase().trim();
      const itSku = (it.sku || "").toLowerCase().trim();
      const itName = (it.name || "").toLowerCase().trim();

      if (
        (lowerCode && (itCode === lowerCode || itSku === lowerCode || itName === lowerCode)) ||
        (lowerName && (itName === lowerName || itCode === lowerName))
      ) {
        return it;
      }
    }

    // Substring match if name is reasonably specific (>= 4 chars)
    if (lowerName && lowerName.length >= 4) {
      for (const it of allItems) {
        const itName = (it.name || "").toLowerCase().trim();
        if (itName && (itName.includes(lowerName) || lowerName.includes(itName))) {
          return it;
        }
      }
    }
  } catch (err) {
    console.warn("⚠️ findInventoryItemForTarget fallback error:", err);
  }

  return null;
}

async function findTargetProject(projName) {
  if (!projName) return null;
  const cleanName = projName.trim();
  if (!cleanName || cleanName === "Other / Custom Project" || cleanName.includes("No assigned projects")) {
    return null;
  }

  try {
    let targetProject = await prisma.project.findFirst({
      where: {
        OR: [
          { name: { equals: cleanName } },
          { code: { equals: cleanName } },
        ],
      },
    });
    if (targetProject) return targetProject;

    targetProject = await prisma.project.findFirst({
      where: {
        OR: [
          { name: { contains: cleanName } },
          { code: { contains: cleanName } },
        ],
      },
    });
    if (targetProject) return targetProject;

    const allProjects = await prisma.project.findMany({
      select: { id: true, name: true, code: true },
    });
    const lowerClean = cleanName.toLowerCase();
    for (const p of allProjects) {
      const pName = (p.name || "").trim().toLowerCase();
      const pCode = (p.code || "").trim().toLowerCase();
      if (
        pName === lowerClean ||
        pCode === lowerClean ||
        (pName && lowerClean.includes(pName)) ||
        (pCode && lowerClean.includes(pCode)) ||
        (pName && pName.includes(lowerClean))
      ) {
        return p;
      }
    }

    // Auto-create project record if custom project name was provided and doesn't exist
    if (!targetProject && cleanName.length >= 2) {
      try {
        const count = await prisma.project.count();
        const genCode = `PROJ-${String(count + 1).padStart(3, "0")}`;
        targetProject = await prisma.project.create({
          data: {
            name: cleanName,
            code: genCode,
            status: "IN_PROGRESS",
            description: `Auto-created project for requested item: ${cleanName}`,
          },
        });
        return targetProject;
      } catch (createErr) {
        console.warn("⚠️ Could not auto-create custom project:", createErr);
      }
    }
  } catch (err) {
    console.warn("⚠️ findTargetProject error:", err);
  }

  return null;
}

function extractRequestedItems(description) {
  if (!description || typeof description !== "string") return [];
  const items = [];

  // Check for JSON payload inside [TOOLS_INVENTORY] block
  if (description.includes("[TOOLS_INVENTORY]")) {
    try {
      const jsonStart = description.indexOf("{", description.indexOf("[TOOLS_INVENTORY]"));
      if (jsonStart !== -1) {
        const jsonEnd = description.lastIndexOf("}");
        if (jsonEnd > jsonStart) {
          const parsed = JSON.parse(description.slice(jsonStart, jsonEnd + 1));
          if (parsed && (parsed.itemName || parsed.inventoryItemId)) {
            items.push({
              id: parsed.inventoryItemId || "",
              code: parsed.inventoryItemId || "",
              name: parsed.itemName || "",
              quantity: parseInt(parsed.quantity || "1", 10) || 1,
              unit: parsed.unit || "Nos",
              productType: parsed.productType || "",
            });
            return items;
          }
        }
      }
    } catch {
      // Fall through to regex parsing
    }
  }

  const marker = "Items (";
  const startIdx = description.indexOf(marker);
  if (startIdx !== -1) {
    const afterMarker = description.substring(startIdx);
    const colonIdx = afterMarker.indexOf(":");
    if (colonIdx !== -1) {
      const body = afterMarker.substring(colonIdx + 1);
      const lines = body.split("\n");
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (/^[A-Za-z\s\/]+:\s*/.test(line) && !/^\d+\./.test(line)) {
          break;
        }
        const match = line.match(/^(?:\d+\.\s*)?(?:\[([^\]]+)\]\s*)?(.*?)(?:\s*\(Qty:\s*(\d+)(?:,\s*([^,)]+))?(?:,\s*([^)]+))?\))?$/i);
        if (match) {
          items.push({
            code: match[1]?.trim() || "",
            name: match[2]?.trim() || "",
            quantity: parseInt(match[3] || "1", 10),
            unit: match[4]?.trim() || "Nos",
            productType: match[5]?.trim() || "",
          });
        }
      }
    }
  }

  if (items.length === 0) {
    const productIdMatch = description.match(/Product ID:\s*([^\n\r|]+)/i) || description.match(/Part Code:\s*([^\n\r|]+)/i);
    const itemNameMatch = description.match(/Item Name:\s*([^\n\r|]+)/i) || description.match(/Tool \/ Item Name:\s*([^\n\r|]+)/i) || description.match(/Consumable \/ Item Name:\s*([^\n\r|]+)/i);
    const quantityMatch = description.match(/Quantity:\s*(\d+)/i);
    const unitMatch = description.match(/Unit:\s*([^\n\r|]+)/i);
    const productTypeMatch = description.match(/Product Type:\s*([^\n\r|]+)/i);
    if (productIdMatch || itemNameMatch) {
      items.push({
        code: productIdMatch ? productIdMatch[1].trim() : "",
        name: itemNameMatch ? itemNameMatch[1].trim() : (productIdMatch ? productIdMatch[1].trim() : "Product"),
        quantity: quantityMatch ? parseInt(quantityMatch[1], 10) : 1,
        unit: unitMatch ? unitMatch[1].trim() : "Nos",
        productType: productTypeMatch ? productTypeMatch[1].trim() : "",
      });
    }
  }

  return items;
}

async function addOrEnsureProductInProject(request, actionUserId = null) {
  if (!request || !request.description) return null;

  try {
    const text = request.description;

    // Check request category: If request Category is Tools, DO NOT add to Admin Projects
    const categoryMatch = text.match(/Category:\s*([^\n\r|]+)/i);
    const categoryVal = categoryMatch ? categoryMatch[1].trim().toLowerCase() : "";
    if (!["project", "product"].includes(categoryVal)) {
      return null; // Tools and general requests belong in Inventory, not project documents.
    }

    const productIdMatch = text.match(/Product ID:\s*([^\n\r|]+)/i);
    const quantityMatch = text.match(/Quantity:\s*(\d+)/i);
    const projectNameMatch = text.match(/Project Name:\s*([^\n\r|]+)/i);
    const projectCodeMatch = text.match(/Project Code:\s*([^\n\r|]+)/i);
    const productTypeMatch = text.match(/Product Type:\s*([^\n\r|]+)/i);
    const itemNameMatch = text.match(/Item Name:\s*([^\n\r|]+)/i);

    const code = productIdMatch ? productIdMatch[1].trim() : null;
    const qty = quantityMatch ? parseInt(quantityMatch[1], 10) : 1;
    const itemName = itemNameMatch ? itemNameMatch[1].trim() : (code || "Product");

    // Look up item in inventory to get its actual Root 1 Category (e.g. Mechanical, Electrical, Pneumatic)
    let invItem = null;
    if (code || itemName) {
      invItem = await prisma.inventoryItem.findFirst({
        where: {
          OR: [
            ...(code ? [{ code: { equals: code } }, { sku: { equals: code } }] : []),
            ...(itemName ? [{ name: { equals: itemName } }] : []),
          ],
        },
        select: { category: true, costPrice: true },
      });
    }

    let rawCategory = productTypeMatch ? productTypeMatch[1].trim() : (invItem?.category || "Mechanical");
    if (rawCategory.toLowerCase() === "project" || rawCategory.toLowerCase() === "product") {
      rawCategory = invItem?.category || "Mechanical";
    }

    const prodCategory = await normalizeProductCategory(rawCategory);

    let projName = projectNameMatch ? projectNameMatch[1].trim() : null;
    let projCode = projectCodeMatch ? projectCodeMatch[1].trim() : null;

    if (!projName && !projCode && request.subject) {
      const projSubjectMatch = request.subject.match(/\[Inventory (?:Taking|Return):\s*([^\]]+)\]/i);
      if (projSubjectMatch && projSubjectMatch[1]) {
        const extracted = projSubjectMatch[1].trim();
        if (!extracted.startsWith("ID:") && !extracted.match(/^[A-Z0-9_-]{3,12}$/i)) {
          projName = extracted;
        }
      }
    }

    if (!projName && !projCode) {
      const allProjects = await prisma.project.findMany({ select: { id: true, name: true, code: true } });
      const fullText = `${request.subject || ""} ${request.description || ""}`.toLowerCase();
      const matched = allProjects.find(p => p.name && p.name.length >= 3 && fullText.includes(p.name.toLowerCase()));
      if (matched) {
        projName = matched.name;
      }
    }

    let targetProject = null;
    if (projCode) {
      targetProject = await findTargetProject(projCode);
    }
    if (!targetProject && projName) {
      targetProject = await findTargetProject(projName);
    }
    if (!targetProject) return null;

    // 1. Ensure Category Folder exists (match existing project folder or create)
    const existingFolders = await prisma.projectDocument.findMany({
      where: {
        projectId: targetProject.id,
        OR: [{ fileType: "folder" }, { fileUrl: "#folder" }],
      },
    });

    const lowerCat = prodCategory.toLowerCase();
    let matchedFolder = existingFolders.find(
      (f) =>
        f.fileName.toLowerCase() === lowerCat ||
        f.fileName.toLowerCase().includes(lowerCat) ||
        lowerCat.includes(f.fileName.toLowerCase())
    );

    if (!matchedFolder && lowerCat.startsWith("mech")) {
      matchedFolder = existingFolders.find((f) => f.fileName.toLowerCase().startsWith("mech"));
    }
    if (!matchedFolder && (lowerCat.includes("pneu") || lowerCat.includes("numat"))) {
      matchedFolder = existingFolders.find(
        (f) => f.fileName.toLowerCase().includes("pneu") || f.fileName.toLowerCase().includes("numat")
      );
    }

    const effectiveFolder = matchedFolder ? matchedFolder.fileName : prodCategory;

    const isExcludedFolder =
      effectiveFolder.toLowerCase().includes("consumable") ||
      effectiveFolder.toLowerCase().includes("consuamble") ||
      effectiveFolder.toLowerCase().includes("general") ||
      effectiveFolder.toLowerCase().includes("genral") ||
      effectiveFolder.toLowerCase() === "tools" ||
      effectiveFolder.toLowerCase() === "tool";

    if (!matchedFolder && !isExcludedFolder) {
      await prisma.projectDocument.create({
        data: {
          projectId: targetProject.id,
          fileName: effectiveFolder,
          fileUrl: "#folder",
          fileType: "folder",
          fileSize: 0,
          uploadedById: actionUserId || request.employeeId || request.reviewedById || "system",
        },
      });
    }

    // 2. Ensure Product Document exists or is updated
    const productDocName = `[${effectiveFolder}] ${code || ""} - ${itemName} (Qty: ${qty})`;
    const existingDoc = await prisma.projectDocument.findFirst({
      where: {
        projectId: targetProject.id,
        fileName: productDocName,
      },
    });

    let foundPrice = 0;
    if (code || itemName) {
      const inv = await prisma.inventoryItem.findFirst({
        where: {
          OR: [
            ...(code ? [{ code: { equals: code } }] : []),
            ...(itemName ? [{ name: { equals: itemName } }] : []),
          ],
        },
        select: { costPrice: true },
      });
      if (inv?.costPrice) foundPrice = inv.costPrice;
    }

    let empName = "";
    if (request.employeeId) {
      const empUser = await prisma.employeeProfile.findUnique({
        where: { id: request.employeeId },
        include: { user: { select: { fullName: true } } },
      });
      if (empUser?.user?.fullName) empName = empUser.user.fullName;
    }

    let approvedByName = "Pending Approval";
    let approvedIso = "";
    if (request.status === "APPROVED" || request.status === "COMPLETED") {
      approvedIso = request.reviewedAt ? new Date(request.reviewedAt).toISOString() : new Date().toISOString();
      if (request.reviewedById) {
        const reviewer = await prisma.user.findUnique({
          where: { id: request.reviewedById },
          select: { fullName: true },
        });
        if (reviewer?.fullName) approvedByName = reviewer.fullName;
      } else {
        approvedByName = "Admin";
      }
    }

    const noteText = String(request.reviewNote || request.adminNote || "");
    const isFoundItem = noteText.includes("[PRODUCT_FOUND]") || request.status === "COMPLETED";
    const foundIso = isFoundItem && request.updatedAt ? new Date(request.updatedAt).toISOString() : "";

    const createdIso = request.createdAt ? new Date(request.createdAt).toISOString() : new Date().toISOString();

    let fileUrlWithPrice = foundPrice > 0 ? `#product?price=${foundPrice}` : "#product";
    fileUrlWithPrice += (fileUrlWithPrice.includes("?") ? "&" : "?") + `emp=${encodeURIComponent(empName || "Employee")}&approvedBy=${encodeURIComponent(approvedByName)}&created=${encodeURIComponent(createdIso)}&approved=${encodeURIComponent(approvedIso)}&found=${encodeURIComponent(foundIso)}&prodId=${encodeURIComponent(code || "")}&status=${encodeURIComponent(request.status || "PENDING")}`;

    if (!existingDoc) {
      await prisma.projectDocument.create({
        data: {
          projectId: targetProject.id,
          fileName: productDocName,
          fileUrl: fileUrlWithPrice,
          fileType: "used_product",
          fileSize: qty,
          uploadedById: actionUserId || request.employeeId || request.reviewedById || "system",
        },
      });

      await prisma.projectActivity.create({
        data: {
          projectId: targetProject.id,
          userId: actionUserId || request.reviewedById || request.employeeId || "system",
          activityType: "product_added",
          description: `Product ${code || itemName} (Qty: ${qty}) was added to project under category "${effectiveFolder}"`,
        },
      });

      return `Added product to Project "${targetProject.name}" under ${effectiveFolder}`;
    } else {
      await prisma.projectDocument.update({
        where: { id: existingDoc.id },
        data: {
          fileUrl: fileUrlWithPrice,
          fileSize: qty,
        },
      });
      return `Updated product in Project "${targetProject.name}" under ${effectiveFolder}`;
    }
  } catch (err) {
    console.warn("⚠️ addOrEnsureProductInProject error:", err);
    return null;
  }
}

async function removeProductFromProjectOnReturn(request, actionUserId = null) {
  if (!request || !request.description) return null;

  try {
    const text = request.description;
    const categoryMatch = text.match(/Category:\s*([^\n\r|]+)/i);
    const categoryVal = categoryMatch ? categoryMatch[1].trim().toLowerCase() : "";
    if (!["project", "product"].includes(categoryVal)) {
      return null;
    }

    const projectNameMatch = text.match(/Project Name:\s*([^\n\r|]+)/i);
    const projectCodeMatch = text.match(/Project Code:\s*([^\n\r|]+)/i);

    let projName = projectNameMatch ? projectNameMatch[1].trim() : null;
    let projCode = projectCodeMatch ? projectCodeMatch[1].trim() : null;

    if (!projName && !projCode && request.subject) {
      const projSubjectMatch = request.subject.match(/\[Inventory (?:Taking|Return):\s*([^\]]+)\]/i);
      if (projSubjectMatch && projSubjectMatch[1]) {
        const extracted = projSubjectMatch[1].trim();
        if (!extracted.startsWith("ID:") && !extracted.match(/^[A-Z0-9_-]{3,12}$/i)) {
          projName = extracted;
        }
      }
    }

    if (!projName && !projCode) {
      const allProjects = await prisma.project.findMany({ select: { id: true, name: true, code: true } });
      const fullText = `${request.subject || ""} ${request.description || ""}`.toLowerCase();
      const matched = allProjects.find(p => p.name && p.name.length >= 3 && fullText.includes(p.name.toLowerCase()));
      if (matched) {
        projName = matched.name;
      }
    }

    let targetProject = null;
    if (projCode) {
      targetProject = await findTargetProject(projCode);
    }
    if (!targetProject && projName) {
      targetProject = await findTargetProject(projName);
    }
    if (!targetProject) return null;

    // Get all returned items
    const returnedItems = extractRequestedItems(text);
    if (returnedItems.length === 0) {
      const productIdMatch = text.match(/Product ID:\s*([^\n\r|]+)/i);
      const itemNameMatch = text.match(/Item Name:\s*([^\n\r|]+)/i);
      const quantityMatch = text.match(/Quantity:\s*(\d+)/i);
      if (productIdMatch || itemNameMatch) {
        returnedItems.push({
          code: productIdMatch ? productIdMatch[1].trim() : "",
          name: itemNameMatch ? itemNameMatch[1].trim() : "",
          quantity: quantityMatch ? parseInt(quantityMatch[1], 10) : 1,
        });
      }
    }

    const removedSummaries = [];

    for (const itm of returnedItems) {
      const targetCode = itm.code;
      const targetName = itm.name;
      const returnQty = Math.max(1, parseInt(itm.quantity || 1, 10));

      // Find matching project document for this product
      const candidateDocs = await prisma.projectDocument.findMany({
        where: {
          projectId: targetProject.id,
          fileType: "used_product",
        },
      });

      const matchedDoc = candidateDocs.find(doc => {
        const docNameLower = (doc.fileName || "").toLowerCase();
        const codeMatch = targetCode && docNameLower.includes(targetCode.toLowerCase());
        const nameMatch = targetName && docNameLower.includes(targetName.toLowerCase());
        return codeMatch || nameMatch;
      });

      if (matchedDoc) {
        const currentQty = Math.max(1, parseInt(matchedDoc.fileSize || 1, 10));
        if (currentQty <= returnQty) {
          // Entire allocated quantity returned -> Delete product entry from project
          await prisma.projectDocument.delete({
            where: { id: matchedDoc.id },
          });
          removedSummaries.push(`Removed "${targetCode || targetName}" from Project "${targetProject.name}"`);
        } else {
          // Partial quantity returned -> Decrement remaining quantity in project
          const remainingQty = currentQty - returnQty;
          const updatedName = matchedDoc.fileName.replace(/\(Qty:\s*\d+\)/i, `(Qty: ${remainingQty})`);
          await prisma.projectDocument.update({
            where: { id: matchedDoc.id },
            data: {
              fileSize: remainingQty,
              fileName: updatedName,
            },
          });
          removedSummaries.push(`Decreased "${targetCode || targetName}" to Qty ${remainingQty} in Project "${targetProject.name}"`);
        }

        await prisma.projectActivity.create({
          data: {
            projectId: targetProject.id,
            userId: actionUserId || request.reviewedById || request.employeeId || "system",
            activityType: "product_returned",
            description: `Product ${targetCode || targetName} (Qty: ${returnQty}) returned to inventory and removed/adjusted in project.`,
          },
        });
      }
    }

    return removedSummaries.length > 0 ? removedSummaries.join(" | ") : null;
  } catch (err) {
    console.warn("⚠️ removeProductFromProjectOnReturn error:", err);
    return null;
  }
}

async function updateEmployeeAssignedTools(request) {
  if (!request || !request.description || !request.employeeId) return null;

  try {
    const text = request.description;
    const categoryMatch = text.match(/Category:\s*([^\n\r|]+)/i);
    const categoryVal = categoryMatch ? categoryMatch[1].trim().toLowerCase() : "";

    const isToolRequest =
      categoryVal.includes("tool") ||
      (request.subject && request.subject.toLowerCase().includes("tool"));

    if (!isToolRequest) {
      return null;
    }

    const actionMatch = text.match(/Action Type:\s*([^\n\r|]+)/i);
    const action = actionMatch ? actionMatch[1].trim().toUpperCase() : "TAKING";

    const itemNameMatch = text.match(/Item Name:\s*([^\n\r|]+)/i);
    const productIdMatch = text.match(/Product ID:\s*([^\n\r|]+)/i);

    const itemName = itemNameMatch ? itemNameMatch[1].trim() : null;
    const productId = productIdMatch ? productIdMatch[1].trim() : null;

    const toolName = itemName || productId;
    if (!toolName) return null;

    const employee = await prisma.employeeProfile.findUnique({
      where: { id: request.employeeId },
      select: { id: true, employeeCode: true, assignedTools: true },
    });

    if (!employee) return null;

    let existingTools = (employee.assignedTools || "")
      .split(/,\s*|\n+/)
      .map((t) => t.trim())
      .filter(Boolean);

    let updatedTools = [...existingTools];

    if (action.includes("TAKING") || action.includes("TAKE") || action.includes("ISSUE")) {
      const alreadyExists = existingTools.some(
        (t) => t.toLowerCase() === toolName.toLowerCase()
      );
      if (!alreadyExists) {
        updatedTools.push(toolName);
      }
    } else if (action.includes("RETURN")) {
      updatedTools = existingTools.filter(
        (t) => {
          const lower = t.toLowerCase();
          const matchesItem = itemName && (lower === itemName.toLowerCase() || lower.includes(itemName.toLowerCase()) || itemName.toLowerCase().includes(lower));
          const matchesProduct = productId && (lower === productId.toLowerCase() || lower.includes(productId.toLowerCase()) || productId.toLowerCase().includes(lower));
          const matchesTool = toolName && (lower === toolName.toLowerCase() || lower.includes(toolName.toLowerCase()) || toolName.toLowerCase().includes(lower));
          return !matchesItem && !matchesProduct && !matchesTool;
        }
      );
    }

    const newToolsStr = updatedTools.join(", ");

    if (newToolsStr !== (employee.assignedTools || "")) {
      await prisma.employeeProfile.update({
        where: { id: employee.id },
        data: { assignedTools: newToolsStr },
      });
      return `[TOOLS_UPDATED] Assigned tools updated for ${employee.employeeCode}: ${newToolsStr || "(No tools assigned)"}`;
    }
  } catch (err) {
    console.warn("⚠️ updateEmployeeAssignedTools error:", err);
  }

  return null;
}

async function handleInventoryStockUpdate(request, note, isProductFoundAction = false, approvedItemsList = null) {
  if (!request || request.type !== "EQUIPMENT" || !request.description) {
    return note || "Request approved.";
  }

  try {
    const text = request.description;
    const productIdMatch = text.match(/Product ID:\s*([^\n\r|]+)/i);
    const itemNameMatch = text.match(/Item Name:\s*([^\n\r|]+)/i) || text.match(/Tool \/ Item Name:\s*([^\n\r|]+)/i);
    const quantityMatch = text.match(/Quantity:\s*(\d+)/i);
    const actionMatch = text.match(/Action Type:\s*([^\n\r|]+)/i);
    const categoryMatch = text.match(/Category:\s*([^\n\r|]+)/i);
    const productTypeMatch = text.match(/Product Type:\s*([^\n\r|]+)/i);
    const unitMatch = text.match(/Unit:\s*([^\n\r|]+)/i);
    const conditionMatch = text.match(/Item Condition:\s*([^\n\r|]+)/i);

    const code = productIdMatch ? productIdMatch[1].trim() : null;
    const itemName = itemNameMatch ? itemNameMatch[1].trim() : null;
    const qty = quantityMatch ? Math.max(1, parseInt(quantityMatch[1], 10)) : 1;
    const requestCategory = categoryMatch ? categoryMatch[1].trim() : null;
    const productType = productTypeMatch ? productTypeMatch[1].trim() : null;
    const unit = unitMatch ? unitMatch[1].trim() : "Nos";
    const condition = conditionMatch ? conditionMatch[1].trim() : null;

    const rawAction = actionMatch ? actionMatch[1].trim().toUpperCase() : "";
    const descLower = text.toLowerCase();
    const subjLower = (request.subject || "").toLowerCase();

    const isExplicitTaking =
      subjLower.includes("inventory taking") ||
      descLower.includes("action type: taking") ||
      descLower.includes("action type: issue");

    const isReturnAction =
      !isExplicitTaking &&
      (rawAction.includes("RETURN") ||
        descLower.includes("action type: return") ||
        descLower.includes("[inventory return") ||
        subjLower.includes("inventory return") ||
        subjLower.includes("return"));

    const noteStr = String(note || "");
    const combinedNotes = `${request.reviewNote || ""} ${noteStr}`;
    const alreadyRestocked =
      combinedNotes.includes("[STOCK_RESTOCKED]") ||
      combinedNotes.includes("[RETURN_RESTOCKED]");
    const alreadyDecremented = combinedNotes.includes("[STOCK_UPDATED]");

    let stockNote = "";

    // ─── 1. RETURN WORKFLOW: Add / Restock into Inventory & Update Qty ───
    if (isReturnAction) {
      const isDeferredReturn = noteStr.includes("Awaiting employee Item Return");
      const shouldRestock =
        !alreadyRestocked &&
        (isProductFoundAction ||
          noteStr.includes("[PRODUCT_FOUND]") ||
          noteStr.includes("[ITEM_RETURNED]") ||
          !isDeferredReturn);

      if (shouldRestock && (code || itemName)) {
        // A. Look up existing inventory item by code, sku, or name using flexible matching
        let item = await findInventoryItemForTarget(code, itemName);

        if (item) {
          // Increment quantity of existing inventory item
          const newQty = (item.quantity || 0) + qty;
          await prisma.inventoryItem.update({
            where: { id: item.id },
            data: { quantity: newQty },
          });
          stockNote = `[STOCK_RESTOCKED] Restocked ${qty} ${item.unit || unit} into inventory for "${item.name}" (Code: ${item.code || item.sku || "N/A"}). New stock: ${newQty} ${item.unit || unit}`;
        } else {
          // Item does NOT exist in inventory module yet! Add it as a new inventory item
          let targetCategoryId = null;
          let resolvedCategoryName = productType || requestCategory || "Tools";

          if (productType) {
            const cat = await prisma.inventoryCategory.findFirst({
              where: {
                OR: [
                  { name: { equals: productType } },
                  { code: { equals: productType } },
                ],
              },
            });
            if (cat) {
              targetCategoryId = cat.id;
              resolvedCategoryName = cat.name;
            }
          }

          if (!targetCategoryId && requestCategory) {
            const cat = await prisma.inventoryCategory.findFirst({
              where: {
                OR: [
                  { name: { equals: requestCategory } },
                  { code: { equals: requestCategory } },
                ],
              },
            });
            if (cat) {
              targetCategoryId = cat.id;
              resolvedCategoryName = cat.name;
            }
          }

          let finalCode = code ? code.trim() : null;
          if (finalCode) {
            const existingCode = await prisma.inventoryItem.findFirst({
              where: { OR: [{ code: finalCode }, { sku: finalCode }] },
            });
            if (existingCode) {
              finalCode = `${finalCode}RET${Date.now().toString().slice(-4)}`;
            }
          } else {
            finalCode = `RET${Date.now().toString().slice(-6)}`;
          }

          let empName = "";
          if (request.employeeId) {
            const emp = await prisma.employeeProfile.findUnique({
              where: { id: request.employeeId },
              include: { user: { select: { fullName: true } } },
            });
            empName = emp?.user?.fullName || emp?.employeeCode || "";
          }

          const newItem = await prisma.inventoryItem.create({
            data: {
              name: itemName || finalCode,
              code: finalCode,
              sku: finalCode,
              categoryId: targetCategoryId,
              category: resolvedCategoryName,
              quantity: qty,
              unit: unit || "Nos",
              minStock: 1,
              maxStock: 100,
              location: "Main Store / Warehouse",
              warehouse: "Main Warehouse",
              description: `Auto-added to inventory on Employee Item Return (Request #${request.id.slice(-6)}${empName ? ` returned by ${empName}` : ""}${condition ? `, Condition: ${condition}` : ""})`,
              date: new Date(),
              createdByName: empName ? `Return: ${empName}` : "Employee Return",
            },
          });

          stockNote = `[STOCK_RESTOCKED] Added returned item to inventory module as "${newItem.name}" (Code: ${newItem.code}) with initial stock ${newItem.quantity} ${newItem.unit}`;
        }

        // B. Update any open InventoryIssue matching this item/request
        try {
          const whereIssue = {
            status: "ISSUED",
            OR: [
              ...(item ? [{ inventoryItemId: item.id }] : []),
              ...(itemName ? [{ itemName: { equals: itemName } }] : []),
              ...(code ? [{ itemName: { contains: code } }] : []),
            ],
          };
          const openIssues = await prisma.inventoryIssue.findMany({ where: whereIssue });
          for (const issue of openIssues) {
            await prisma.inventoryIssue.update({
              where: { id: issue.id },
              data: {
                status: "RETURNED",
                returnDate: new Date(),
                notes: issue.notes
                  ? `${issue.notes} | Returned via Request #${request.id.slice(-6)}`
                  : `Returned via Request #${request.id.slice(-6)}`,
              },
            });
          }
        } catch (issueErr) {
          console.warn("⚠️ Error updating related inventory issues on return:", issueErr);
        }
      }
    }
    // ─── 2. TAKING / ISSUE WORKFLOW: Decrement Qty ONLY on Employee Product Found ───
    else {
      // Stock quantity MUST NOT change until the employee clicks "Item Found" (Product Found)
      const shouldUpdateStock = (isProductFoundAction || noteStr.includes("[PRODUCT_FOUND]")) && !alreadyDecremented;

      if (shouldUpdateStock) {
        // Extract all requested items (supports single item, multi-item arrays, and [TOOLS_INVENTORY] json)
        const allTargetItems = extractRequestedItems(text);
        if (allTargetItems.length === 0 && (code || itemName)) {
          allTargetItems.push({ code, name: itemName, quantity: qty, unit });
        }

        // Fetch employee details to assign in InventoryIssue
        let employeeName = "Employee";
        let projectName = "AutoCard Assembly Line 1";
        try {
          if (request.employeeId) {
            const empProf = await prisma.employeeProfile.findUnique({
              where: { id: request.employeeId },
              include: { user: { select: { fullName: true } } },
            });
            if (empProf?.user?.fullName) employeeName = empProf.user.fullName;
            else if (empProf?.employeeCode) employeeName = `Employee ${empProf.employeeCode}`;
          }
        } catch {}

        try {
          const prjMatch = text.match(/Project Name:\s*([^\n\r|]+)/i);
          if (prjMatch && prjMatch[1]) projectName = prjMatch[1].trim();
        } catch {}

        const stockUpdateNotes = [];
        const shortageItems = [];
        for (const target of allTargetItems) {
          const tCode = target.code;
          const tName = target.name;
          const tId = target.id;
          const tQty = Math.max(1, parseInt(target.quantity || 1, 10));

          if (!tCode && !tName && !tId) continue;

          const item = await findInventoryItemForTarget(tCode, tName, tId);

          if (item) {
            const newQty = Math.max(0, (item.quantity || 0) - tQty);
            await prisma.inventoryItem.update({
              where: { id: item.id },
              data: { quantity: newQty },
            });
            stockUpdateNotes.push(`[STOCK_UPDATED] Stock updated for ${item.code || item.name} (${item.quantity} -> ${newQty} ${item.unit || "Nos"})`);

            // Create inventory issue (Outward log) so it shows in Inventory Out view
            try {
              await prisma.inventoryIssue.create({
                data: {
                  inventoryItemId: item.id,
                  itemName: item.name || tName || "Issued Item",
                  assignedToPerson: employeeName,
                  projectName: projectName,
                  companyName: "TECHWARE AUTOMATION (INDIA)",
                  quantity: tQty,
                  issueDate: new Date(),
                  status: "ISSUED",
                  notes: `Issued via Request #${request.id.slice(-6)} [PRODUCT_FOUND]`,
                },
              });
            } catch (issueLogErr) {
              console.warn("⚠️ Error creating InventoryIssue log on Item Found:", issueLogErr);
            }
          } else {
            console.warn(`⚠️ Item not found in inventory catalog for code="${tCode}", name="${tName}"`);
          }
        }

        if (stockUpdateNotes.length > 0) {
          stockNote = stockUpdateNotes.join(" | ");
        }
      }
    }

    // Project Documents Update on Approval:
    // If Taking request: ensure product added under Project Category Folder
    // If Return request: remove/decrement product from Project Category Folder
    if (isReturnAction) {
      const returnProjNote = await removeProductFromProjectOnReturn(request, request.reviewedById);
      if (returnProjNote) {
        stockNote = stockNote ? `${stockNote} | ${returnProjNote}` : returnProjNote;
      }
    } else if (isProductFoundAction) {
      const projectNote = await addOrEnsureProductInProject(request, request.reviewedById);
      if (projectNote) {
        stockNote = stockNote ? `${stockNote} | ${projectNote}` : projectNote;
      }
    }

    // Update Employee assignedTools on Tool Request Approval
    const toolsNote = await updateEmployeeAssignedTools(request);
    if (toolsNote) {
      stockNote = stockNote ? `${stockNote} | ${toolsNote}` : toolsNote;
    }

    return note ? `${note} | ${stockNote}` : `Request approved. | ${stockNote}`;
  } catch (err) {
    console.warn("⚠️ Inventory stock & project update error on approval:", err);
  }

  return note || "Request approved.";
}

async function reviewRequest(
  req,
  res,
  decision,
) {
  try {
    const parsed =
      reviewSchema.safeParse(
        req.body || {},
      );

    if (!parsed.success) {
      return res.status(400).json({
        message:
          "Invalid review data.",
      });
    }

    const note =
      parsed.data.note?.trim() ||
      parsed.data.reason?.trim() ||
      null;

    const requestId =
      req.params.id;

    /*
    |--------------------------------------------------------------------------
    | FIND REQUEST
    |--------------------------------------------------------------------------
    */

    const request =
      await prisma.employeeRequest.findUnique({
        where: {
          id: requestId,
        },
      });

    if (!request) {
      return res.status(404).json({
        message: "Request not found.",
      });
    }

    /*
    |--------------------------------------------------------------------------
    | ONLY PENDING REQUESTS
    |--------------------------------------------------------------------------
    */

    if (request.status !== "PENDING") {
      return res.status(400).json({
        message:
          "This request has already been reviewed.",
      });
    }

    const isReviewerAdmin =
      req.user.role === "ADMIN" ||
      req.user.customRole?.name?.toUpperCase() === "ADMIN";

    if (!isReviewerAdmin) {
      const dbUser = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: {
          role: true,
          roleId: true,
          customRole: { select: { name: true } },
        },
      });

      const isUserAdmin =
        dbUser?.role === "ADMIN" ||
        dbUser?.customRole?.name?.toUpperCase() === "ADMIN";

      if (!isUserAdmin) {
        const roleModules = dbUser?.roleId
          ? await prisma.roleModule.findMany({
              where: { roleId: dbUser.roleId },
              select: { moduleKey: true },
            })
          : [];
        const userKeys = new Set(roleModules.map((m) => m.moduleKey));

        if (request.type === "CORRECTION") {
          const canApproveCorrection = userKeys.has("approvals-forgot-punch") || userKeys.has("approvals");
          if (!canApproveCorrection) {
            return res.status(403).json({
              message: "Access denied. You do not have permission to review Forgot Punch requests.",
            });
          }
        } else if (request.type === "EQUIPMENT") {
          const canApproveEquipment =
            userKeys.has("approvals-tools-inventory") ||
            userKeys.has("approvals-tools") ||
            userKeys.has("approvals");
          if (!canApproveEquipment) {
            return res.status(403).json({
              message: "Access denied. You do not have permission to review Tools & Inventory requests.",
            });
          }
        }
      }
    }

    /*
    |--------------------------------------------------------------------------
    | REJECT
    |--------------------------------------------------------------------------
    |
    | IMPORTANT:
    |
    | Never modify existing attendance.
    |
    */

    if (decision === "reject") {
      const updatedRequest =
        await prisma.employeeRequest.update({
          where: {
            id: requestId,
          },

          data: {
            status: "REJECTED",

            reviewNote:
              note ||
              "Forgot Punch request rejected.",

            reviewedById:
              req.user.id,

            reviewedAt:
              new Date(),
          },
        });

      return res.json({
        message:
          "Request rejected. Existing attendance was preserved.",

        request:
          updatedRequest,
      });
    }

    /*
    |--------------------------------------------------------------------------
    | APPROVE
    |--------------------------------------------------------------------------
    */

    const correction =
      request.type === "CORRECTION"
        ? parseCorrectionRequest(
            request.description,
          )
        : null;

function buildSplitRemainderDescription(originalDesc, remainingItems) {
  if (!originalDesc || !Array.isArray(remainingItems) || remainingItems.length === 0) return "";
  const lines = originalDesc.split("\n");
  const baseLines = [];

  for (const line of lines) {
    const l = line.trim();
    if (
      l.startsWith("Action Type:") ||
      l.startsWith("Category:") ||
      l.startsWith("Project Name:") ||
      l.startsWith("Project Code:") ||
      l.startsWith("Urgency Level:") ||
      l.startsWith("Date:")
    ) {
      baseLines.push(line);
    }
  }

  if (remainingItems.length === 1) {
    const it = remainingItems[0];
    baseLines.push(
      `Product ID: ${it.code}`,
      `Item Name: ${it.name}`,
      `Quantity: ${it.remainingQty}`,
      `Unit: ${it.unit || "Nos"}`
    );
  } else {
    baseLines.push(`Items (${remainingItems.length}):`);
    remainingItems.forEach((it, idx) => {
      baseLines.push(
        `${idx + 1}. [${it.code}] ${it.name} (Qty: ${it.remainingQty}, ${it.unit || "Nos"})`
      );
    });
  }

  baseLines.push(
    `Purpose / Work Details / Remarks: [AUTO-SPLIT REMAINDER] Awaiting inventory stock restock from Request.`
  );

  return baseLines.join("\n");
}

async function computeReservedStockForItem(targetItem, excludeRequestId = null) {
  if (!targetItem || (!targetItem.id && !targetItem.code && !targetItem.name)) return 0;
  try {
    const activeApprovedRequests = await prisma.employeeRequest.findMany({
      where: {
        type: "EQUIPMENT",
        status: "APPROVED",
        ...(excludeRequestId ? { id: { not: excludeRequestId } } : {}),
      },
      select: {
        id: true,
        description: true,
        subject: true,
        reviewNote: true,
      },
    });

    let reservedCount = 0;
    const targetCodeUpper = (targetItem.code || targetItem.sku || "").trim().toUpperCase();
    const targetNameUpper = (targetItem.name || "").trim().toUpperCase();
    const targetIdStr = targetItem.id ? String(targetItem.id) : null;

    for (const req of activeApprovedRequests) {
      const noteStr = String(req.reviewNote || "");
      // If already collected or completed, not in reserved limbo
      if (noteStr.includes("[PRODUCT_FOUND]") || noteStr.includes("[STOCK_UPDATED]")) {
        continue;
      }

      const desc = req.description || "";
      const subj = req.subject || "";
      const descLower = desc.toLowerCase();
      const subjLower = subj.toLowerCase();

      // Only TAKING/ISSUE requests reserve stock; RETURN requests do not reserve
      const isReturn =
        descLower.includes("action type: return") ||
        subjLower.includes("inventory return") ||
        descLower.includes("[inventory return") ||
        subjLower.includes("return");

      if (isReturn) continue;

      const itemsInReq = extractRequestedItems(desc);
      for (const itm of itemsInReq) {
        const itmCodeUpper = (itm.code || "").trim().toUpperCase();
        const itmNameUpper = (itm.name || "").trim().toUpperCase();
        const itmIdStr = itm.id ? String(itm.id) : null;

        const isMatch =
          (targetIdStr && itmIdStr && targetIdStr === itmIdStr) ||
          (targetCodeUpper && itmCodeUpper && targetCodeUpper === itmCodeUpper) ||
          (targetNameUpper && itmNameUpper && targetNameUpper === itmNameUpper);

        if (isMatch) {
          const qty = Math.max(1, parseInt(itm.quantity || 1, 10));
          reservedCount += qty;
        }
      }
    }

    return reservedCount;
  } catch (err) {
    console.warn("⚠️ computeReservedStockForItem error:", err);
    return 0;
  }
}

async function validateInventoryStockAvailability(request, approvedMap = null) {
  if (!request || request.type !== "EQUIPMENT" || !request.description) {
    return { ok: true };
  }

  const text = request.description;
  const actionMatch = text.match(/Action Type:\s*([^\n\r|]+)/i);
  const action = actionMatch ? actionMatch[1].trim().toUpperCase() : "TAKING";

  if (!action.includes("TAKING") && !action.includes("TAKE")) {
    return { ok: true };
  }

  const requestedItems = extractRequestedItems(text);
  if (requestedItems.length === 0) return { ok: true };

  for (const itm of requestedItems) {
    const code = itm.code;
    const effectiveQty = approvedMap && approvedMap[code] !== undefined ? approvedMap[code] : itm.quantity;
    if (effectiveQty <= 0) continue; // 0 approved means deferred/skipped, so not blocking stock check

    const item = await findInventoryItemForTarget(code, itm.name, itm.id);

    if (!item) {
      return {
        ok: false,
        message: `Cannot approve request: Product ID '${code || itm.name}' was not found in catalog.`,
      };
    }

    const currentPhysicalStock = Number(item.quantity) || 0;
    const reservedStock = await computeReservedStockForItem(item, request.id);
    const availableUnreservedStock = Math.max(0, currentPhysicalStock - reservedStock);

    if (availableUnreservedStock <= 0) {
      return {
        ok: false,
        message: `Cannot approve request: '${item.name || item.code}' is out of stock (0 available).`,
      };
    }
    if (availableUnreservedStock < effectiveQty) {
      return {
        ok: false,
        message: `Cannot approve request: '${item.name || item.code}' only has ${availableUnreservedStock} available (requested/approving ${effectiveQty}).`,
      };
    }
  }

  return { ok: true };
}

    /*
    |--------------------------------------------------------------------------
    | NORMAL REQUEST
    |--------------------------------------------------------------------------
    */

    if (!correction) {
      let approvedMap = null;
      if (Array.isArray(parsed.data.approvedItems)) {
        approvedMap = {};
        parsed.data.approvedItems.forEach((ai) => {
          if (ai.code) approvedMap[ai.code] = ai.approvedQty;
        });
      }

      // Check stock availability
      const stockCheck = await validateInventoryStockAvailability(request, approvedMap);
      if (!stockCheck.ok) {
        return res.status(400).json({
          message: stockCheck.message,
        });
      }

      // Detect auto-split shortage if partial approval given
      const requestedItems = extractRequestedItems(request.description);
      const remainingShortages = [];
      const approvedItemsList = [];

      for (const itm of requestedItems) {
        const approvedQty = approvedMap && approvedMap[itm.code] !== undefined ? approvedMap[itm.code] : itm.quantity;
        approvedItemsList.push({ ...itm, approvedQty });

        if (itm.quantity > approvedQty) {
          remainingShortages.push({
            code: itm.code,
            name: itm.name,
            unit: itm.unit,
            remainingQty: itm.quantity - approvedQty,
          });
        }
      }

      // If any shortage remains, create an auto-split remainder request for backorder
      let createdShortageRequest = null;
      if (remainingShortages.length > 0) {
        const remainderDesc = buildSplitRemainderDescription(request.description, remainingShortages);
        const remainderSubject = `[SHORTAGE BACKORDER] ${remainingShortages.map(s => `${s.name} (${s.remainingQty} ${s.unit || "Nos"})`).join(", ")}`;

        createdShortageRequest = await prisma.employeeRequest.create({
          data: {
            employeeId: request.employeeId,
            type: "EQUIPMENT",
            subject: remainderSubject.slice(0, 160),
            description: remainderDesc,
            status: "PENDING",
            reviewNote: `[ON_HOLD] Shortage remainder (${remainingShortages.map(s => `${s.remainingQty} ${s.unit}`).join(", ")}) awaiting warehouse restock.`,
          },
        });
      }

      const finalReviewNote = await handleInventoryStockUpdate(request, note, false, approvedItemsList);
      let safeReviewNote = typeof finalReviewNote === "string" ? finalReviewNote.slice(0, 4000) : finalReviewNote;

      if (remainingShortages.length > 0) {
        safeReviewNote = `${safeReviewNote} | [PARTIALLY_APPROVED] Approved: ${approvedItemsList.map(a => `${a.name} (${a.approvedQty} ${a.unit})`).join(", ")}. Remaining shortage auto-split to Request #${createdShortageRequest?.id?.slice(0, 8)}.`;
      }

      const updatedRequest =
        await prisma.employeeRequest.update({
          where: {
            id: requestId,
          },

          data: {
            status: "APPROVED",

            reviewNote: safeReviewNote,

            reviewedById:
              req.user.id,

            reviewedAt:
              new Date(),
          },
        });

      return res.json({
        message: remainingShortages.length > 0
          ? `Partially approved (${approvedItemsList.map(a => `${a.approvedQty} ${a.unit}`).join(", ")}). Remaining ${remainingShortages.map(s => `${s.remainingQty} ${s.unit}`).join(", ")} placed on Shortage Hold.`
          : "Request approved.",

        request:
          updatedRequest,
        shortageRequest: createdShortageRequest,
      });
    }

    /*
    |--------------------------------------------------------------------------
    | CORRECTION DATE
    |--------------------------------------------------------------------------
    */

    const dateKey =
      getDateKey(
        correction.date,
      );

    if (!dateKey) {
      return res.status(400).json({
        message:
          "Invalid attendance date.",
      });
    }

    const attendanceRange =
      getAttendanceDayRange(
        dateKey,
      );

    if (!attendanceRange) {
      return res.status(400).json({
        message:
          "Invalid attendance date range.",
      });
    }

    /*
    |--------------------------------------------------------------------------
    | REQUESTED TIMES
    |--------------------------------------------------------------------------
    */

    const requestedCheckIn =
      correction.checkInTime
        ? timeToDate(
            dateKey,
            correction.checkInTime,
          )
        : null;

    let checkOutDateKey = (correction.checkOutDate ? getDateKey(correction.checkOutDate) : null) || dateKey;
    if (!correction.checkOutDate && correction.isOvernight) {
      const nextDate = new Date(`${dateKey}T12:00:00+05:30`);
      nextDate.setDate(nextDate.getDate() + 1);
      checkOutDateKey = nextDate.toISOString().slice(0, 10);
    }

    const requestedCheckOut =
      correction.checkOutTime
        ? timeToDate(
            checkOutDateKey,
            correction.checkOutTime,
          )
        : null;

    if (
      correction.checkInTime &&
      !requestedCheckIn
    ) {
      return res.status(400).json({
        message:
          "Invalid Check In time.",
      });
    }

    if (
      correction.checkOutTime &&
      !requestedCheckOut
    ) {
      return res.status(400).json({
        message:
          "Invalid Check Out time.",
      });
    }

    /*
    |--------------------------------------------------------------------------
    | FIND EXISTING ATTENDANCE
    |--------------------------------------------------------------------------
    */

    const attendance =
      await prisma.attendance.findFirst({
        where: {
          employeeId:
            request.employeeId,

          date: {
            gte:
              attendanceRange.start,

            lt:
              attendanceRange.end,
          },
        },

        orderBy: {
          date: "asc",
        },
      });

    /*
    |--------------------------------------------------------------------------
    | PRESERVE EXISTING PUNCHES
    |--------------------------------------------------------------------------
    */

    let finalCheckIn =
      attendance?.checkIn ||
      null;

    let finalCheckOut =
      attendance?.checkOut ||
      null;

    /*
    |--------------------------------------------------------------------------
    | APPLY CHECK IN
    |--------------------------------------------------------------------------
    */

    if (
      correction.punchType ===
        "check-in" ||
      correction.punchType ===
        "both" ||
      correction.punchType ===
        "time-edit"
    ) {
      if (requestedCheckIn) {
        finalCheckIn =
          requestedCheckIn;
      }
    }

    /*
    |--------------------------------------------------------------------------
    | APPLY CHECK OUT
    |--------------------------------------------------------------------------
    */

    if (
      correction.punchType ===
        "check-out" ||
      correction.punchType ===
        "both" ||
      correction.punchType ===
        "time-edit"
    ) {
      if (requestedCheckOut) {
        finalCheckOut =
          requestedCheckOut;
      }
    }

    /*
    |--------------------------------------------------------------------------
    | VALIDATE ORDER
    |--------------------------------------------------------------------------
    */

    if (
      finalCheckIn &&
      finalCheckOut
    ) {
      if (
        finalCheckOut.getTime() <=
        finalCheckIn.getTime()
      ) {
        return res.status(400).json({
          message:
            "Check Out must be later than Check In.",
        });
      }
    }

    /*
    |--------------------------------------------------------------------------
    | CALCULATE WORKED HOURS
    |--------------------------------------------------------------------------
    */

    const workedHours =
      calculateWorkedHours(
        finalCheckIn,
        finalCheckOut,
      );

    const isHolOrSun = Boolean(
      (attendanceRange?.start && new Date(attendanceRange.start).getDay() === 0)
    );
    const overtimeHours = calculateOvertimeHours(workedHours, isHolOrSun);

    /*
    |--------------------------------------------------------------------------
    | TRANSACTION
    |--------------------------------------------------------------------------
    */

    const result =
      await prisma.$transaction(
        async (transaction) => {
          let updatedAttendance;

          /*
          |--------------------------------------------------------------------------
          | EXISTING ATTENDANCE
          |--------------------------------------------------------------------------
          */

          const isCrossDayApproved = checkOutDateKey > dateKey || correction.isOvernight;
          const overnightApproveDetail = isCrossDayApproved
            ? ` (Overnight shift: In on ${dateKey}, Out on ${checkOutDateKey})`
            : "";

          if (attendance) {
            updatedAttendance =
              await transaction.attendance.update(
                {
                  where: {
                    id: attendance.id,
                  },

                  data: {
                    checkIn:
                      finalCheckIn,

                    checkOut:
                      finalCheckOut,

                    workedHours,

                    overtimeHours,

                    status:
                      "PRESENT",

                    note: [
                      attendance.note
                        ? attendance.note.replace(/\.?\s*Pending admin approval\.?/gi, ". Approved by admin.")
                        : "",
                      `Forgot Punch approved. Reason: ${correction.reason || "Forgot Punch request."}${overnightApproveDetail}`,
                      note || "",
                    ]
                      .filter(Boolean)
                      .join(" "),
                  },
                },
              );
          } else {
            /*
            |--------------------------------------------------------------------------
            | NO ATTENDANCE
            |--------------------------------------------------------------------------
            */

            updatedAttendance =
              await transaction.attendance.create(
                {
                  data: {
                    employeeId:
                      request.employeeId,

                    date:
                      attendanceRange.start,

                    checkIn:
                      finalCheckIn,

                    checkOut:
                      finalCheckOut,

                    workedHours,

                    overtimeHours,

                    status:
                      "PRESENT",

                    note: [
                      `Forgot Punch approved. Reason: ${correction.reason || "Forgot Punch request."}${overnightApproveDetail}`,
                      note || "",
                    ]
                      .filter(Boolean)
                      .join(" "),
                  },
                },
              );
          }

          /*
          |--------------------------------------------------------------------------
          | UPDATE REQUEST
          |--------------------------------------------------------------------------
          */

          const updatedRequest =
            await transaction.employeeRequest.update(
              {
                where: {
                  id: requestId,
                },

                data: {
                  status:
                    "APPROVED",

                  reviewNote:
                    note ||
                    "Forgot Punch request approved.",

                  reviewedById:
                    req.user.id,

                  reviewedAt:
                    new Date(),
                },
              },
            );

          return {
            updatedRequest,

            updatedAttendance,
          };
        },
      );

    /*
    |--------------------------------------------------------------------------
    | RESPONSE
    |--------------------------------------------------------------------------
    */

    return res.json({
      message:
        "Forgot Punch approved and attendance updated successfully.",

      request:
        result.updatedRequest,

      attendance: {
        id:
          result.updatedAttendance.id,

        date:
          result.updatedAttendance.date,

        checkIn:
          result.updatedAttendance.checkIn,

        checkOut:
          result.updatedAttendance.checkOut,

        workedHours:
          result.updatedAttendance
            .workedHours,

        status:
          result.updatedAttendance
            .status,
      },
    });
  } catch (error) {
    console.error(
      "❌ REVIEW REQUEST ERROR:",
      error,
    );

    return res.status(500).json({
      message:
        error?.message ||
        "Failed to review request.",
    });
  }
}

/*
|--------------------------------------------------------------------------
| EMPLOYEE - MARK PRODUCT FOUND / RECEIVED
|--------------------------------------------------------------------------
|
| POST /api/requests/:id/found
|
| Allows employee who created an EQUIPMENT request to mark it as FOUND / COMPLETED
| after Admin approves it.
|
|--------------------------------------------------------------------------
*/
async function addProductToProjectOnFound(request) {
  return addOrEnsureProductInProject(request, request.employeeId);
}

/*
|--------------------------------------------------------------------------
| EMPLOYEE - ITEM RETURN
|--------------------------------------------------------------------------
|
| POST /api/requests/:id/item-return
|
| Allows employee who created an EQUIPMENT return request to mark the item
| as returned / handed over to admin/inventory store.
|
|--------------------------------------------------------------------------
*/
router.post("/:id/item-return", async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Authentication required." });
    }

    const cleanReqId = String(req.params.id).replace(/^request-/, "");
    const userId = req.user.id || req.user.userId;
    const isAdmin =
      req.user.role === "ADMIN" ||
      req.user.customRole?.name?.toUpperCase() === "ADMIN";
    const employee = await getEmployeeProfile(userId);
    if (!employee && !isAdmin) {
      return res.status(404).json({ message: "Employee profile not found." });
    }

    const request = await prisma.employeeRequest.findUnique({
      where: { id: cleanReqId },
    });

    if (!request) {
      return res.status(404).json({ message: "Request not found." });
    }

    if (!isAdmin) {
      const isOwner =
        (employee && request.employeeId === employee.id) ||
        (employee && request.employeeId === employee.userId) ||
        request.employeeId === userId;
      if (!isOwner) {
        return res.status(403).json({ message: "Not authorized to update this request." });
      }
    }

    if (request.status !== "PENDING" && request.status !== "APPROVED") {
      return res.status(400).json({
        message: "Cannot mark Item Return for this request status.",
      });
    }

    const handoverNote = req.body?.note || req.body?.remarks || "Employee physically returned item to inventory store.";
    const currentNote = request.reviewNote || "";

    const newNote = currentNote.includes("[ITEM_RETURNED]")
      ? currentNote
      : [currentNote, `[ITEM_RETURNED] ${handoverNote}`].filter(Boolean).join(" | ");

    // Remove tool from employee's assigned tools if it's a tool return
    try {
      await updateEmployeeAssignedTools(request);
    } catch (toolErr) {
      console.warn("⚠️ updateEmployeeAssignedTools on item-return failed:", toolErr);
    }

    const updated = await prisma.employeeRequest.update({
      where: { id: cleanReqId },
      data: {
        reviewNote: typeof newNote === "string" ? newNote.slice(0, 4000) : newNote,
      },
    });

    return res.json({
      message: "Item Return confirmed! Item handed over to store. Awaiting Admin confirmation.",
      request: updated,
    });
  } catch (error) {
    console.error("❌ ITEM RETURN ERROR:", error);
    return res.status(500).json({ message: "Failed to submit item return." });
  }
});

const handleFoundRequest = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Authentication required." });
    }

    const cleanReqId = String(req.params.id).replace(/^request-/, "");
    const userId = req.user.id || req.user.userId;
    let isAdmin =
      req.user.role === "ADMIN" ||
      req.user.customRole?.name?.toUpperCase() === "ADMIN";

    if (!isAdmin && userId) {
      try {
        const dbUser = await prisma.user.findUnique({
          where: { id: userId },
          select: {
            role: true,
            roleId: true,
            customRole: { select: { name: true } },
          },
        });
        if (
          dbUser?.role === "ADMIN" ||
          dbUser?.customRole?.name?.toUpperCase() === "ADMIN"
        ) {
          isAdmin = true;
        } else if (dbUser?.roleId) {
          const roleModules = await prisma.roleModule.findMany({
            where: { roleId: dbUser.roleId },
            include: { module: { select: { slug: true } } },
          });
          const slugs = roleModules.map((rm) => rm.module?.slug).filter(Boolean);
          if (
            slugs.some(
              (s) =>
                s === "approvals" ||
                s === "approvals-tools" ||
                s === "approvals-tools-inventory" ||
                s === "inventory"
            )
          ) {
            isAdmin = true;
          }
        }
      } catch (checkErr) {
        console.warn("⚠️ Role check error in handleFoundRequest:", checkErr);
      }
    }

    const employee = await getEmployeeProfile(userId);
    if (!employee && !isAdmin) {
      return res.status(404).json({ message: "Employee profile not found." });
    }

    const request = await prisma.employeeRequest.findUnique({
      where: { id: cleanReqId },
    });

    if (!request) {
      return res.status(404).json({ message: "Request not found." });
    }

    const descLower = typeof request.description === "string" ? request.description.toLowerCase() : "";
    const subjLower = typeof request.subject === "string" ? request.subject.toLowerCase() : "";
    const isExplicitTaking =
      subjLower.includes("inventory taking") ||
      descLower.includes("action type: taking") ||
      descLower.includes("action type: issue");

    const isReturnRequest =
      !isExplicitTaking &&
      (descLower.includes("action type: return") ||
        subjLower.includes("inventory return") ||
        descLower.includes("[inventory return") ||
        subjLower.includes("return"));

    if (!isAdmin) {
      const isOwner =
        (employee && request.employeeId === employee.id) ||
        (employee && request.employeeId === employee.userId) ||
        request.employeeId === userId;
      if (!isOwner) {
        return res.status(403).json({ message: "Not authorized to update this request." });
      }
    }

    // If already marked as found or completed, return success idempotently
    const noteText = String(request.reviewNote || "");
    if (request.status === "COMPLETED" || noteText.includes("[PRODUCT_FOUND]")) {
      return res.json({
        message: "Product already marked as found.",
        request,
      });
    }

    if (!isReturnRequest && request.status !== "APPROVED") {
      return res.status(400).json({
        message: "Only approved requests can be marked as found/received.",
      });
    }

    if (isReturnRequest && request.status !== "PENDING" && request.status !== "APPROVED") {
      return res.status(400).json({
        message: "Cannot mark return item found for this request status.",
      });
    }

    const isReturnPendingQuality = isReturnRequest && !request.reviewNote?.includes("[QUALITY_INSPECTED]");

    const nowIso = new Date().toISOString();
    const foundNoteText = isReturnRequest
      ? `[PRODUCT_FOUND] [STORE_RECEIVED] [FOUND_AT:${nowIso}] Admin / Store keeper confirmed item physically received and found in store.`
      : `[PRODUCT_FOUND] [FOUND_AT:${nowIso}] Product found and collected by employee.`;

    const cleanReviewNote = (request.reviewNote || "").replace(/\[ITEM_NOT_FOUND\][^|]*/g, "").trim();
    const noteWithFound = [cleanReviewNote, foundNoteText].filter(Boolean).join(" | ");

    // Fetch employee details to assign in InventoryIssue
    let employeeName = "Employee";
    let projectName = "AutoCard Assembly Line 1";
    try {
      if (request.employeeId) {
        const empProf = await prisma.employeeProfile.findUnique({
          where: { id: request.employeeId },
          include: { user: { select: { fullName: true } } },
        });
        if (empProf?.user?.fullName) employeeName = empProf.user.fullName;
        else if (empProf?.employeeCode) employeeName = `Employee ${empProf.employeeCode}`;
      }
    } catch {}

    try {
      const prjMatch = (request.description || "").match(/Project Name:\s*([^\n\r|]+)/i);
      if (prjMatch && prjMatch[1]) projectName = prjMatch[1].trim();
    } catch {}

    // Extract target items
    const allTargetItems = extractRequestedItems(request.description || "");
    if (allTargetItems.length === 0) {
      const pidM = (request.description || "").match(/Product ID:\s*([^\n\r|]+)/i);
      const inmM = (request.description || "").match(/Item Name:\s*([^\n\r|]+)/i) || (request.description || "").match(/Tool \/ Item Name:\s*([^\n\r|]+)/i);
      const qtyM = (request.description || "").match(/Quantity:\s*(\d+)/i);
      const untM = (request.description || "").match(/Unit:\s*([^\n\r|]+)/i);
      if (pidM || inmM) {
        allTargetItems.push({
          code: pidM ? pidM[1].trim() : "",
          name: inmM ? inmM[1].trim() : "",
          quantity: qtyM ? Math.max(1, parseInt(qtyM[1], 10)) : 1,
          unit: untM ? untM[1].trim() : "Nos",
        });
      }
    }

    // ATOMIC TRANSACTION: Concurrency protection, stock boundary check & issue creation
    let updated = null;
    let stockNoteSummary = "";

    try {
      const txResult = await prisma.$transaction(async (tx) => {
        // 1. Re-fetch request inside transaction to guard against concurrent Item Found clicks
        const currentReq = await tx.employeeRequest.findUnique({
          where: { id: cleanReqId },
        });

        if (!currentReq || currentReq.status === "COMPLETED" || (currentReq.reviewNote && currentReq.reviewNote.includes("[PRODUCT_FOUND]"))) {
          return { alreadyCompleted: true, request: currentReq };
        }

        const stockUpdateNotes = [];
        const shortageItems = [];

        // 2. Process stock updates inside transaction
        if (isReturnRequest) {
          // Return restocking inside transaction (use flexible finder or create new item if not in inventory)
          for (const target of allTargetItems) {
            const tQty = Math.max(1, parseInt(target.quantity || 1, 10));
            const tCode = target.code;
            const tName = target.name;
            const tId = target.id;
            const tUnit = target.unit || "Nos";

            let item = null;
            if (tId) {
              item = await tx.inventoryItem.findUnique({ where: { id: tId } });
            }
            if (!item && tCode) {
              item = await tx.inventoryItem.findFirst({
                where: { OR: [{ code: tCode }, { sku: tCode }] },
              });
            }
            if (!item && tName) {
              item = await tx.inventoryItem.findFirst({
                where: { name: tName },
              });
            }

            if (item) {
              const newQty = (item.quantity || 0) + tQty;
              await tx.inventoryItem.update({
                where: { id: item.id },
                data: { quantity: { increment: tQty } },
              });
              stockUpdateNotes.push(`[STOCK_RESTOCKED] Restocked ${tQty} ${item.unit || tUnit} into inventory for "${item.name}". New stock: ${newQty}`);
            } else {
              // Create new inventory item if it didn't exist in catalog
              let finalCode = tCode ? tCode.trim() : null;
              if (finalCode) {
                const existingCode = await tx.inventoryItem.findFirst({
                  where: { OR: [{ code: finalCode }, { sku: finalCode }] },
                });
                if (existingCode) {
                  finalCode = `${finalCode}RET${Date.now().toString().slice(-4)}`;
                }
              } else {
                finalCode = `RET${Date.now().toString().slice(-6)}`;
              }

              const newItem = await tx.inventoryItem.create({
                data: {
                  name: tName || finalCode,
                  code: finalCode,
                  sku: finalCode,
                  category: "Tools",
                  quantity: tQty,
                  unit: tUnit,
                  minStock: 1,
                  maxStock: 100,
                  location: "Main Store / Warehouse",
                  warehouse: "Main Warehouse",
                  description: `Auto-added to inventory on Employee Item Return (Request #${cleanReqId.slice(-6)}${employeeName ? ` returned by ${employeeName}` : ""})`,
                  date: new Date(),
                  createdByName: employeeName ? `Return: ${employeeName}` : "Employee Return",
                },
              });
              stockUpdateNotes.push(`[STOCK_RESTOCKED] Added returned item to inventory module as "${newItem.name}" (Code: ${newItem.code}) with initial stock ${newItem.quantity} ${newItem.unit}`);
            }
          }
        } else {
          // Taking / Issue: Atomic decrement with strict non-negative check
          for (const target of allTargetItems) {
            const tCode = target.code;
            const tName = target.name;
            const tId = target.id;
            const tQty = Math.max(1, parseInt(target.quantity || 1, 10));

            if (!tCode && !tName && !tId) continue;

            let item = null;
            if (tId) {
              item = await tx.inventoryItem.findUnique({ where: { id: tId } });
            }
            if (!item && tCode) {
              item = await tx.inventoryItem.findFirst({
                where: { OR: [{ code: tCode }, { sku: tCode }] },
              });
            }
            if (!item && tName) {
              item = await tx.inventoryItem.findFirst({
                where: { name: tName },
              });
            }

            if (!item) {
              throw new Error(`Item '${tCode || tName}' not found in inventory catalog.`);
            }

            const currentQty = Number(item.quantity) || 0;
            let issueQty = tQty;
            if (currentQty < tQty) {
              issueQty = Math.max(0, currentQty);
              shortageItems.push({
                name: item.name || tName || "Item",
                code: item.code || tCode || "N/A",
                requestedQty: tQty,
                availableQty: currentQty,
                shortageQty: tQty - issueQty,
                unit: item.unit || "Nos",
              });
            }

            if (issueQty > 0) {
              // Decrement stock atomically
              await tx.inventoryItem.update({
                where: { id: item.id },
                data: { quantity: { decrement: issueQty } },
              });

              // Record outward issue log
              await tx.inventoryIssue.create({
                data: {
                  inventoryItemId: item.id,
                  itemName: item.name || tName || "Issued Item",
                  assignedToPerson: employeeName,
                  projectName: projectName,
                  companyName: "TECHWARE AUTOMATION (INDIA)",
                  quantity: issueQty,
                  issueDate: new Date(),
                  status: "ISSUED",
                  notes: `Issued via Request #${currentReq.id.slice(-6)} [PRODUCT_FOUND]`,
                },
              });

              stockUpdateNotes.push(`[STOCK_UPDATED] Stock updated for ${item.code || item.name} (${currentQty} -> ${currentQty - issueQty} ${item.unit || "Nos"})`);
            } else {
              stockUpdateNotes.push(`[OUT_OF_STOCK] ${item.code || item.name} (${tQty} ${item.unit || "Nos"} pending restock)`);
            }
          }
        }

        const combinedNoteText = [noteWithFound, ...stockUpdateNotes].filter(Boolean).join(" | ");

        // 3. Update request status inside transaction
        // For return requests awaiting Quality Testing, status remains PENDING until Quality Tested (OK / Not OK)
        const nextStatus = isReturnPendingQuality ? "PENDING" : "COMPLETED";
        const updatedReq = await tx.employeeRequest.update({
          where: { id: cleanReqId },
          data: {
            status: nextStatus,
            reviewNote: combinedNoteText.slice(0, 4000),
          },
        });

        return { alreadyCompleted: false, request: updatedReq, notes: stockUpdateNotes.join(" | ") };
      });

      if (txResult.alreadyCompleted) {
        return res.json({
          message: "Product already marked as found.",
          request: txResult.request,
        });
      }

      updated = txResult.request;
      stockNoteSummary = txResult.notes;
    } catch (txError) {
      console.error("❌ Atomic Item Found transaction error:", txError);
      return res.status(400).json({
        message: txError.message || "Failed to mark item found due to stock or inventory error.",
      });
    }

    try {
      if (!isReturnRequest) {
        try {
          await addProductToProjectOnFound(updated);
        } catch (projErr) {
          console.warn("⚠️ addProductToProjectOnFound failed:", projErr);
        }
      } else {
        try {
          await removeProductFromProjectOnReturn(updated, updated.employeeId);
        } catch (remErr) {
          console.warn("⚠️ removeProductFromProjectOnReturn failed:", remErr);
        }
        try {
          await updateEmployeeAssignedTools(request);
        } catch (toolErr) {
          console.warn("⚠️ updateEmployeeAssignedTools failed:", toolErr);
        }
      }
    } catch (sideEffectErr) {
      console.warn("⚠️ Product found post-processing error:", sideEffectErr);
    }

    let requestCategory = "";
    try {
      requestCategory = (request.description || "").match(/Category:\s*([^\n\r|]+)/i)?.[1]
        ?.trim()
        .toLowerCase() || "";
    } catch {
      requestCategory = "";
    }
    const isProjectCategory = ["project", "product"].includes(requestCategory);
    const inventoryFolder = requestCategory?.includes("tool")
      ? "Tools"
      : "General / Consumables";

    return res.json({
      message: isReturnRequest
        ? "Found Item! Return confirmed, stock updated and restocked to inventory."
        : isProjectCategory
          ? "Product marked as found/received successfully! Inventory stock updated and item added to project category folder."
          : `Product marked as found/received successfully! Inventory stock updated and saved under Inventory > ${inventoryFolder}.`,
      request: updated,
    });
  } catch (error) {
    console.error("❌ MARK PRODUCT FOUND ERROR:", error);
    return res.status(500).json({
      message: error?.message || "Failed to update product status.",
    });
  }
};

router.post("/:id/found", handleFoundRequest);
router.put("/:id/found", handleFoundRequest);

const handleNotFoundRequest = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Authentication required." });
    }

    const cleanReqId = String(req.params.id).replace(/^request-/, "");
    const userId = req.user.id || req.user.userId;
    let isAdmin =
      req.user.role === "ADMIN" ||
      req.user.customRole?.name?.toUpperCase() === "ADMIN";

    if (!isAdmin && userId) {
      try {
        const dbUser = await prisma.user.findUnique({
          where: { id: userId },
          select: {
            role: true,
            roleId: true,
            customRole: { select: { name: true } },
          },
        });
        if (
          dbUser?.role === "ADMIN" ||
          dbUser?.customRole?.name?.toUpperCase() === "ADMIN"
        ) {
          isAdmin = true;
        } else if (dbUser?.roleId) {
          const roleModules = await prisma.roleModule.findMany({
            where: { roleId: dbUser.roleId },
            include: { module: { select: { slug: true } } },
          });
          const slugs = roleModules.map((rm) => rm.module?.slug).filter(Boolean);
          if (
            slugs.some(
              (s) =>
                s === "approvals" ||
                s === "approvals-tools" ||
                s === "approvals-tools-inventory" ||
                s === "inventory"
            )
          ) {
            isAdmin = true;
          }
        }
      } catch (checkErr) {
        console.warn("⚠️ Role check error in handleNotFoundRequest:", checkErr);
      }
    }

    const employee = await getEmployeeProfile(userId);
    if (!employee && !isAdmin) {
      return res.status(404).json({ message: "Employee profile not found." });
    }

    const request = await prisma.employeeRequest.findUnique({
      where: { id: cleanReqId },
    });

    if (!request) {
      return res.status(404).json({ message: "Request not found." });
    }

    if (!isAdmin) {
      const isOwner =
        (employee && request.employeeId === employee.id) ||
        (employee && request.employeeId === employee.userId) ||
        request.employeeId === userId;
      if (!isOwner) {
        return res.status(403).json({ message: "Not authorized to update this request." });
      }
    }

    const reason = req.body?.reason || req.body?.note || "Item could not be found in store / workshop.";
    const notFoundNote = `[ITEM_NOT_FOUND] Employee reported item NOT FOUND: ${reason}`;
    const currentNote = request.reviewNote || "";
    const cleanCurrentNote = currentNote.replace(/\[ITEM_NOT_FOUND\][^|]*/g, "").trim();
    const updatedNote = [cleanCurrentNote, notFoundNote].filter(Boolean).join(" | ");

    const updated = await prisma.employeeRequest.update({
      where: { id: cleanReqId },
      data: {
        reviewNote: updatedNote.slice(0, 4000),
      },
    });

    return res.json({
      message: "Reported as Not Found. Admin has been notified to investigate or restock.",
      request: updated,
    });
  } catch (error) {
    console.error("❌ NOT FOUND REQUEST ERROR:", error);
    return res.status(500).json({ message: "Failed to record item not found." });
  }
};

router.post("/:id/not-found", handleNotFoundRequest);
router.put("/:id/not-found", handleNotFoundRequest);

/*
|--------------------------------------------------------------------------
| ADMIN - APPROVE
|--------------------------------------------------------------------------
|
| POST /api/requests/:id/approve
|
|--------------------------------------------------------------------------
*/

router.post(
  "/:id/approve",
  checkRolePermission(["approvals-forgot-punch", "approvals-tools-inventory", "approvals-tools", "approvals"]),

  (req, res) =>
    reviewRequest(
      req,
      res,
      "approve",
    ),
);

/*
|--------------------------------------------------------------------------
| ADMIN - REJECT
|--------------------------------------------------------------------------
|
| POST /api/requests/:id/reject
|
|--------------------------------------------------------------------------
*/

router.post(
  "/:id/reject",
  checkRolePermission(["approvals-forgot-punch", "approvals-tools-inventory", "approvals-tools", "approvals"]),

  (req, res) =>
    reviewRequest(
      req,
      res,
      "reject",
    ),
);

/*
|--------------------------------------------------------------------------
| ADMIN - QUALITY TEST (OK / NOT OK) FOR RETURN REQUESTS
|--------------------------------------------------------------------------
|
| POST /api/requests/:id/quality-test
|
| Once Admin clicks "Found Item" on returned equipment, Admin conducts
| physical Quality Testing.
| - qualityResult: "OK" (Good condition -> restock into inventory stock, COMPLETED)
| - qualityResult: "NOT_OK" (Damaged/scrap -> do not restock, flag for maintenance, COMPLETED)
|--------------------------------------------------------------------------
*/
router.post(
  "/:id/quality-test",
  checkRolePermission(["approvals-tools-inventory", "approvals-tools", "approvals"]),
  async (req, res) => {
    try {
      const cleanReqId = String(req.params.id).replace(/^request-/, "");
      const { qualityResult, condition, remarks } = req.body;
      const isOk = String(qualityResult).toUpperCase() === "OK";

      const request = await prisma.employeeRequest.findUnique({
        where: { id: cleanReqId },
      });

      if (!request) {
        return res.status(404).json({ message: "Request not found." });
      }

      const descLower = typeof request.description === "string" ? request.description.toLowerCase() : "";
      const subjLower = typeof request.subject === "string" ? request.subject.toLowerCase() : "";
      const isReturnRequest =
        descLower.includes("action type: return") ||
        subjLower.includes("inventory return") ||
        descLower.includes("[inventory return") ||
        subjLower.includes("return");

      if (!isReturnRequest) {
        return res.status(400).json({ message: "Quality testing is only applicable to return requests." });
      }

      // Extract target items to restock if OK
      const allTargetItems = extractRequestedItems(request.description || "");
      if (allTargetItems.length === 0) {
        const pidM = (request.description || "").match(/Product ID:\s*([^\n\r|]+)/i);
        const inmM = (request.description || "").match(/Item Name:\s*([^\n\r|]+)/i) || (request.description || "").match(/Tool \/ Item Name:\s*([^\n\r|]+)/i);
        const qtyM = (request.description || "").match(/Quantity:\s*(\d+)/i);
        const untM = (request.description || "").match(/Unit:\s*([^\n\r|]+)/i);
        if (pidM || inmM) {
          allTargetItems.push({
            code: pidM ? pidM[1].trim() : "",
            name: inmM ? inmM[1].trim() : "",
            quantity: qtyM ? Math.max(1, parseInt(qtyM[1], 10)) : 1,
            unit: untM ? untM[1].trim() : "Nos",
          });
        }
      }

      let employeeName = "Employee";
      if (request.employeeId) {
        try {
          const empProf = await prisma.employeeProfile.findUnique({
            where: { id: request.employeeId },
            include: { user: { select: { fullName: true } } },
          });
          if (empProf?.user?.fullName) employeeName = empProf.user.fullName;
        } catch {}
      }

      const qualityTag = isOk
        ? `[QUALITY_INSPECTED:OK] [QUALITY_PASSED] Quality Tested: OK (Passed). Condition: ${condition || "Good Condition"}. Remarks: ${remarks || "Restocked to warehouse stock"}`
        : `[QUALITY_INSPECTED:NOT_OK] [QUALITY_FAILED] Quality Tested: NOT OK (Failed / Defective). Condition: ${condition || "Damaged"}. Remarks: ${remarks || "Defective - Scrapped or sent for repair"}`;

      const stockNotes = [];

      // If OK, restock item into inventory stock if not already restocked
      if (isOk && !request.reviewNote?.includes("[STOCK_RESTOCKED]")) {
        for (const target of allTargetItems) {
          const tQty = Math.max(1, parseInt(target.quantity || 1, 10));
          const tCode = target.code;
          const tName = target.name;
          const tId = target.id;
          const tUnit = target.unit || "Nos";

          let item = null;
          if (tId) {
            item = await prisma.inventoryItem.findUnique({ where: { id: tId } });
          }
          if (!item && tCode) {
            item = await prisma.inventoryItem.findFirst({
              where: { OR: [{ code: tCode }, { sku: tCode }] },
            });
          }
          if (!item && tName) {
            item = await prisma.inventoryItem.findFirst({
              where: { name: tName },
            });
          }

          if (item) {
            const newQty = (item.quantity || 0) + tQty;
            await prisma.inventoryItem.update({
              where: { id: item.id },
              data: { quantity: { increment: tQty } },
            });
            stockNotes.push(`[STOCK_RESTOCKED] Restocked ${tQty} ${item.unit || tUnit} for "${item.name}". New stock: ${newQty}`);
          } else {
            let finalCode = tCode ? tCode.trim() : null;
            if (finalCode) {
              const existingCode = await prisma.inventoryItem.findFirst({
                where: { OR: [{ code: finalCode }, { sku: finalCode }] },
              });
              if (existingCode) {
                finalCode = `${finalCode}RET${Date.now().toString().slice(-4)}`;
              }
            } else {
              finalCode = `RET${Date.now().toString().slice(-6)}`;
            }

            const newItem = await prisma.inventoryItem.create({
              data: {
                name: tName || finalCode,
                code: finalCode,
                sku: finalCode,
                category: "Tools",
                quantity: tQty,
                unit: tUnit,
                minStock: 1,
                maxStock: 100,
                location: "Main Store / Warehouse",
                warehouse: "Main Warehouse",
                description: `Auto-added to inventory on Quality Tested Return (Request #${cleanReqId.slice(-6)}${employeeName ? ` returned by ${employeeName}` : ""})`,
                date: new Date(),
                createdByName: employeeName ? `Return: ${employeeName}` : "Employee Return",
              },
            });
            stockNotes.push(`[STOCK_RESTOCKED] Added returned item to inventory as "${newItem.name}" (${newItem.code}) with initial stock ${newItem.quantity} ${newItem.unit}`);
          }
        }
      }

      const combinedReviewNote = [
        request.reviewNote || "",
        qualityTag,
        ...stockNotes,
      ].filter(Boolean).join(" | ").slice(0, 4000);

      const updated = await prisma.employeeRequest.update({
        where: { id: cleanReqId },
        data: {
          status: "COMPLETED",
          reviewNote: combinedReviewNote,
          reviewedById: req.user.id,
          reviewedAt: new Date(),
        },
      });

      return res.json({
        message: isOk
          ? "Quality Test passed! Return verified, item marked OK and restocked to inventory."
          : "Quality Test recorded as NOT OK (Defective/Damaged). Completed without restocking to usable inventory.",
        request: updated,
      });
    } catch (error) {
      console.error("❌ QUALITY TEST ERROR:", error);
      return res.status(500).json({ message: error.message || "Failed to process quality test." });
    }
  }
);

/*
|--------------------------------------------------------------------------
| ADMIN - HOLD (OUT OF STOCK / UNAVAILABLE)
|--------------------------------------------------------------------------
|
| POST /api/requests/:id/hold
|
|--------------------------------------------------------------------------
*/

router.post(
  "/:id/hold",
  checkRolePermission(["approvals-forgot-punch", "approvals-tools-inventory", "approvals-tools", "approvals"]),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { note, reason } = req.body;
      const holdNote = note || reason || "Product currently out of stock / unavailable.";

      const request = await prisma.employeeRequest.findUnique({
        where: { id },
      });

      if (!request) {
        return res.status(404).json({ message: "Request not found." });
      }

      const updated = await prisma.employeeRequest.update({
        where: { id },
        data: {
          status: "PENDING",
          reviewNote: `[ON_HOLD] ${holdNote}`,
          reviewedById: req.user.id,
          reviewedAt: new Date(),
        },
      });

      return res.json({
        message: "Request placed on hold successfully.",
        request: updated,
      });
    } catch (error) {
      console.error("❌ HOLD REQUEST ERROR:", error);
      return res.status(500).json({ message: "Failed to place request on hold." });
    }
  }
);

/*
|--------------------------------------------------------------------------
| EXPORT
|--------------------------------------------------------------------------
*/


/*
|--------------------------------------------------------------------------
| NOTIFY EMPLOYEES ON INVENTORY RESTOCK
|--------------------------------------------------------------------------
|
| Scans for open shortage remainder requests waiting for this item code/name,
| sends in-app notifications to the employees and marks them ready.
|
|--------------------------------------------------------------------------
*/
async function notifyShortagesOnRestock(item) {
  if (!item) return 0;
  try {
    const itemCode = (item.code || item.sku || "").trim().toLowerCase();
    const itemName = (item.name || "").trim().toLowerCase();

    // Find all pending shortage requests on hold waiting for restock
    const pendingHoldRequests = await prisma.employeeRequest.findMany({
      where: {
        type: "EQUIPMENT",
        status: "PENDING",
        reviewNote: {
          contains: "[ON_HOLD]",
        },
      },
      include: {
        employee: {
          select: {
            id: true,
            userId: true,
            user: { select: { fullName: true } },
          },
        },
      },
    });

    let notifiedCount = 0;
    for (const req of pendingHoldRequests) {
      const desc = req.description || "";
      const isShortageRemainder = desc.includes("[AUTO-SPLIT REMAINDER]") || req.reviewNote?.includes("Shortage");

      // Check if this request is waiting for this item
      const descLower = desc.toLowerCase();
      const matchesItem =
        (itemCode && descLower.includes(itemCode)) ||
        (itemName && descLower.includes(itemName));

      if (matchesItem && isShortageRemainder && req.employee?.userId) {
        // Send notification to employee
        await prisma.notification.create({
          data: {
            userId: req.employee.userId,
            title: "Item Restocked in Store! 📦",
            message: `Good news! Your remaining requested item "${item.name}" (Code: ${item.code || "N/A"}) is now restocked with ${item.quantity} ${item.unit || "Nos"} available. Please visit store to collect.`,
            type: "EQUIPMENT",
            referenceId: req.id,
            isRead: false,
          },
        });

        // Update request note so employee sees in dashboard
        await prisma.employeeRequest.update({
          where: { id: req.id },
          data: {
            reviewNote: `[RESTOCKED_AVAILABLE] Item has been restocked in inventory! Available in store now: ${item.quantity} ${item.unit || "Nos"}.`,
          },
        });

        notifiedCount++;
      }
    }
    return notifiedCount;
  } catch (err) {
    console.warn("⚠️ notifyShortagesOnRestock error:", err);
    return 0;
  }
}

async function expireStaleApprovedRequests() {
  try {
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);

    // Find EQUIPMENT requests approved more than 48 hours ago and never collected
    const staleRequests = await prisma.employeeRequest.findMany({
      where: {
        type: "EQUIPMENT",
        status: "APPROVED",
        reviewedAt: { lte: fortyEightHoursAgo },
      },
      include: {
        employee: { select: { userId: true } },
      },
    });

    let expiredCount = 0;
    for (const req of staleRequests) {
      const note = String(req.reviewNote || "");
      if (note.includes("[PRODUCT_FOUND]") || note.includes("[STOCK_UPDATED]")) {
        continue;
      }

      const expiredNote = `[EXPIRED_UNCOLLECTED] Request automatically cancelled after 48 hours without collection. Reserved stock released.`;
      const updatedNote = [note, expiredNote].filter(Boolean).join(" | ");

      await prisma.employeeRequest.update({
        where: { id: req.id },
        data: {
          status: "REJECTED",
          reviewNote: updatedNote.slice(0, 4000),
        },
      });

      if (req.employee?.userId) {
        try {
          await prisma.notification.create({
            data: {
              userId: req.employee.userId,
              title: "Request Expired ⏳",
              message: `Your approved tool/inventory request #${req.id.slice(-6)} expired because it was not collected within 48 hours. The reserved stock has been released.`,
              type: "EQUIPMENT",
              referenceId: req.id,
              isRead: false,
            },
          });
        } catch {}
      }

      expiredCount++;
    }

    if (expiredCount > 0) {
      console.log(`🧹 Auto-expired ${expiredCount} uncollected approved inventory request(s). Reserved stock released.`);
    }

    return expiredCount;
  } catch (err) {
    console.warn("⚠️ expireStaleApprovedRequests error:", err);
    return 0;
  }
}

export { addOrEnsureProductInProject, notifyShortagesOnRestock, expireStaleApprovedRequests };
// Update a pending request (used by employee when editing a request)
router.patch("/:id", async (req, res) => {
  try {
    const requestId = req.params.id;
    const { type, subject, description, items } = req.body || {};

    const existing = await prisma.employeeRequest.findUnique({
      where: { id: requestId },
      include: { employee: { select: { userId: true } } },
    });

    if (!existing) {
      return res.status(404).json({ message: "Request not found." });
    }

    const isAdmin =
      req.user.role === "ADMIN" ||
      req.user.customRole?.name?.toUpperCase() === "ADMIN";
    if (!isAdmin && existing.employee?.userId !== req.user.id) {
      return res.status(403).json({ message: "Access denied." });
    }

    if (existing.status !== "PENDING") {
      return res.status(400).json({ message: "Only pending requests can be updated." });
    }

    let nextDescription = description !== undefined ? String(description).trim() : existing.description;
    if (description === undefined && Array.isArray(items) && items.length > 0) {
      const lines = String(existing.description || "").split("\n");
      const headerLines = [];
      const footerLines = [];
      for (const line of lines) {
        const l = line.trim();
        if (
          l.startsWith("Action Type:") ||
          l.startsWith("Category:") ||
          l.startsWith("Project Name:") ||
          l.startsWith("Project Code:") ||
          l.startsWith("Urgency Level:") ||
          l.startsWith("Date:")
        ) {
          headerLines.push(line);
        } else if (l.startsWith("Purpose / Work Details / Remarks:")) {
          footerLines.push(line);
        }
      }
      const itemLines =
        items.length === 1
          ? [
              `Product ID: ${items[0].code || "CUSTOM"}`,
              `Item Name: ${items[0].name || items[0].code || "Item"}`,
              `Quantity: ${Number(items[0].quantity) || 1}`,
              `Unit: ${items[0].unit || "Nos"}`,
            ]
          : [
              `Items (${items.length}):`,
              ...items.map(
                (it, idx) =>
                  `${idx + 1}. [${it.code || "CUSTOM"}] ${it.name || it.code || "Item"} (Qty: ${Number(it.quantity) || 1}, ${it.unit || "Nos"})`
              ),
            ];
      nextDescription = [...headerLines, ...itemLines, ...footerLines].join("\n");
    }

    const updated = await prisma.employeeRequest.update({
      where: { id: requestId },
      data: {
        ...(type ? { type } : {}),
        ...(subject ? { subject: String(subject).trim() } : {}),
        ...(nextDescription !== undefined ? { description: nextDescription } : {}),
      },
    });

    // Trigger shortage/out-of-stock email alert if updated EQUIPMENT (TAKING) request has short items
    if (updated.type === "EQUIPMENT" && updated.description) {
      try {
        const actionMatch = updated.description.match(/Action Type:\s*([^\n\r|]+)/i);
        const action = actionMatch ? actionMatch[1].trim().toUpperCase() : "TAKING";
        if (action.includes("TAKING") || action.includes("TAKE")) {
          const requestedItems = extractRequestedItems(updated.description);
          const urgencyMatch = updated.description.match(/Urgency Level:\s*([^\n\r|]+)/i);
          const urgency = urgencyMatch ? urgencyMatch[1].trim() : "Normal";
          const shortItems = [];

          for (const itm of requestedItems) {
            const invItem = await findInventoryItemForTarget(itm.code, itm.name, itm.id);
            if (!invItem) continue;
            const currentPhysicalStock = Number(invItem.quantity) || 0;
            const reservedStock = await computeReservedStockForItem(invItem, updated.id);
            const availableQty = Math.max(0, currentPhysicalStock - reservedStock);
            if (availableQty < itm.quantity) {
              shortItems.push({
                inventoryItemId: invItem.id,
                name: invItem.name || itm.name || itm.code,
                requestedQty: itm.quantity,
                availableQty,
                shortageQty: itm.quantity - availableQty,
                unit: invItem.unit || itm.unit || "Nos",
              });
            }
          }

          if (shortItems.length > 0) {
            await handleShortageEmailOnRequest({
              requestId: updated.id,
              requestedBy: req.user?.fullName || req.user?.email || "Employee",
              requestedByEmail: req.user?.email || null,
              urgency,
              shortItems,
            });
          }
        }
      } catch (shortageErr) {
        console.warn("⚠️ Shortage email trigger error on update:", shortageErr);
      }
    }

    return res.json({
      message: "Request updated successfully.",
      request: updated,
    });
  } catch (err) {
    console.error("PATCH /requests/:id error:", err);
    return res.status(500).json({ message: "Failed to update request." });
  }
});

export default router;