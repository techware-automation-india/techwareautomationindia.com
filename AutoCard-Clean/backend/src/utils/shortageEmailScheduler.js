import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import prisma from "../prismaClient.js";
import { sendShortageAlertEmail, sendDailyShortageDigestEmail } from "./emailService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, "../../data");
const alertSettingsPath = path.join(dataDir, "inventory-alert-settings.json");
const pendingShortagesPath = path.join(dataDir, "pending-shortage-emails.json");
const orderEmailSettingsPath = path.resolve(__dirname, "../../order-email-settings.json");

function readOrderSettingsEmails() {
  try {
    if (fs.existsSync(orderEmailSettingsPath)) {
      const parsed = JSON.parse(fs.readFileSync(orderEmailSettingsPath, "utf8"));
      if (parsed?.notifyShortageItem === false && parsed?.notifyOutOfStockItem === false) {
        return [];
      }
      return Array.isArray(parsed?.adminOrderEmails) ? parsed.adminOrderEmails : [];
    }
  } catch {}
  return [];
}

async function getRecipientEmails() {
  const collected = [...readOrderSettingsEmails()];
  try {
    const dbOrderSetting = await prisma.orderEmailSetting?.findUnique({ where: { id: "default" } });
    if (dbOrderSetting && Array.isArray(dbOrderSetting.adminOrderEmails)) {
      if (!(dbOrderSetting.notifyShortageItem === false && dbOrderSetting.notifyOutOfStockItem === false)) {
        collected.push(...dbOrderSetting.adminOrderEmails);
      }
    }
  } catch {}
  try {
    const dbSetting = await prisma.inventoryAlertSetting?.findUnique({ where: { id: "default" } });
    if (dbSetting) {
      collected.push(
        ...(Array.isArray(dbSetting.employeeEmails) ? dbSetting.employeeEmails : []),
        ...(Array.isArray(dbSetting.adminEmails) ? dbSetting.adminEmails : []),
      );
    }
  } catch {}
  try {
    if (fs.existsSync(alertSettingsPath)) {
      const settings = JSON.parse(fs.readFileSync(alertSettingsPath, "utf8"));
      collected.push(
        ...(Array.isArray(settings.employeeEmails) ? settings.employeeEmails : []),
        ...(Array.isArray(settings.adminEmails) ? settings.adminEmails : []),
      );
    }
  } catch (err) {
    console.error("[shortageEmailScheduler] Failed to read alert-settings.json:", err);
  }
  return [...new Set(collected.map((e) => String(e || "").trim().toLowerCase()).filter(Boolean))];
}

function readPendingShortages() {
  try {
    if (fs.existsSync(pendingShortagesPath)) {
      const parsed = JSON.parse(fs.readFileSync(pendingShortagesPath, "utf8"));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (err) {
    console.error("[shortageEmailScheduler] Failed to read pending-shortage-emails.json:", err);
  }
  return [];
}

function writePendingShortages(list) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(pendingShortagesPath, JSON.stringify(list, null, 2));
  } catch (err) {
    console.error("[shortageEmailScheduler] Failed to write pending-shortage-emails.json:", err);
  }
}

/**
 * Called when a request with short items is created.
 * - Normal urgency -> queued for daily 5:00 PM digest email
 * - Urgent / Emergency -> sent immediately
 */
export async function handleShortageEmailOnRequest({ requestId, requestedBy, requestedByEmail, urgency, shortItems }) {
  if (!Array.isArray(shortItems) || shortItems.length === 0) return;

  const normalizedUrgency = String(urgency || "Normal").trim().toUpperCase();
  const isImmediate = normalizedUrgency.includes("EMERGENCY") || normalizedUrgency.includes("EMG");
  const baseEmails = await getRecipientEmails();
  console.log("📧 [shortageEmailScheduler] handleShortageEmailOnRequest data:", {
    requestId,
    requestedBy,
    urgency,
    normalizedUrgency,
    isImmediate,
    baseEmails,
    shortItemsCount: shortItems.length,
  });

  if (isImmediate) {
    const toEmails = requestedByEmail
      ? [...new Set([...baseEmails, String(requestedByEmail).trim().toLowerCase()])]
      : baseEmails;
    if (toEmails.length > 0) {
      return await sendShortageAlertEmail({
        toEmails,
        requestedBy,
        urgency: urgency || "Emergency",
        requestId,
        items: shortItems,
      });
    }
    return { success: false, error: "No recipient emails configured in Admin Settings." };
  }

  // Urgent / Normal urgency: queue for 6:00 PM daily digest until restocked
  const pending = readPendingShortages();
  for (const item of shortItems) {
    pending.push({
      requestId,
      requestedBy,
      requestedByEmail: requestedByEmail ? String(requestedByEmail).trim().toLowerCase() : null,
      inventoryItemId: item.inventoryItemId || null,
      name: item.name,
      requestedQty: item.requestedQty,
      availableQty: item.availableQty,
      shortageQty: item.shortageQty,
      unit: item.unit || "Nos",
      urgency: urgency || "Normal",
      recordedAt: new Date().toISOString(),
    });
  }
  writePendingShortages(pending);
}

let lastSentDateKey = null;
let lastFridayOosKey = null;

async function sendWeeklyOutOfStockEmail(now, toEmails) {
  try {
    if (fs.existsSync(orderEmailSettingsPath)) {
      const parsed = JSON.parse(fs.readFileSync(orderEmailSettingsPath, "utf8"));
      if (parsed?.notifyOutOfStockItem === false) return;
    }
    const oosItems = await prisma.inventoryItem.findMany({
      where: { quantity: { lte: 0 } },
      select: { id: true, name: true, code: true, sku: true, unit: true, category: true, specifications: true, description: true },
      orderBy: { name: "asc" },
    });
    if (!oosItems.length || !toEmails.length) return;

    const shortages = oosItems.map((it) => {
      let specStr = "";
      if (it.specifications) {
        let raw = it.specifications;
        if (typeof raw === "string") {
          try { raw = JSON.parse(raw); } catch {}
        }
        if (Array.isArray(raw)) {
          specStr = raw.filter((s) => s && (s.key || s.value)).map((s) => `${s.key || ""}: ${s.value || ""}`.trim()).join(", ");
        } else if (raw && typeof raw === "object") {
          specStr = Object.entries(raw).map(([k, v]) => `${k}: ${v}`).join(", ");
        }
      }
      return {
        requestId: "WEEKLY-OOS",
        requestedBy: "Weekly Stock Audit",
        categoryPath: it.category || "Inventory",
        name: `${it.name}${it.code || it.sku ? ` (${it.code || it.sku})` : ""}`,
        specs: specStr || it.description || "—",
        requestedQty: 0,
        availableQty: 0,
        shortageQty: 0,
        unit: it.unit || "Nos",
      };
    });

    await sendDailyShortageDigestEmail({
      toEmails,
      shortages,
      dateLabel: `Weekly Out of Stock Report — ${now.toLocaleDateString("en-IN")}`,
    });
    console.log(`📧 [shortageEmailScheduler] Weekly Friday 5 PM Out-of-Stock email sent (${oosItems.length} items)`);
  } catch (err) {
    console.error("[shortageEmailScheduler] Weekly Friday OOS email error:", err);
  }
}

export function startDailyShortageEmailScheduler() {
  setInterval(async () => {
    try {
      const now = new Date();
      const hour = now.getHours();
      const minute = now.getMinutes();
      // Weekly Out-of-Stock Report (configurable day & time in Order Email Settings, default Friday 17:00)
      let oosDay = 5;
      let oosHour = 17;
      let oosMinute = 0;
      try {
        if (fs.existsSync(orderEmailSettingsPath)) {
          const cfg = JSON.parse(fs.readFileSync(orderEmailSettingsPath, "utf8"));
          if (Number.isInteger(Number(cfg?.outOfStockDay))) oosDay = Number(cfg.outOfStockDay);
          if (/^\d{2}:\d{2}$/.test(String(cfg?.outOfStockTime || ""))) {
            const [h, m] = String(cfg.outOfStockTime).split(":").map(Number);
            if (!Number.isNaN(h) && !Number.isNaN(m)) {
              oosHour = h;
              oosMinute = m;
            }
          }
        }
      } catch {}

      if (now.getDay() === oosDay && hour === oosHour && minute === oosMinute) {
        const friKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}-${oosHour}:${oosMinute}`;
        if (lastFridayOosKey !== friKey) {
          lastFridayOosKey = friKey;
          const baseEmails = await getRecipientEmails();
          await sendWeeklyOutOfStockEmail(now, baseEmails);
        }
      }

      let digestHour = 17;
      let digestMinute = 0;
      try {
        if (fs.existsSync(orderEmailSettingsPath)) {
          const cfg = JSON.parse(fs.readFileSync(orderEmailSettingsPath, "utf8"));
          if (/^\d{2}:\d{2}$/.test(String(cfg?.shortageDigestTime || ""))) {
            const [dh, dm] = String(cfg.shortageDigestTime).split(":").map(Number);
            if (!Number.isNaN(dh) && !Number.isNaN(dm)) {
              digestHour = dh;
              digestMinute = dm;
            }
          }
        }
      } catch {}

      if (hour !== digestHour || minute !== digestMinute) return;

      const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}-${hour}`;
      if (lastSentDateKey === dateKey) return;

      const pending = readPendingShortages();
      if (pending.length === 0) {
        lastSentDateKey = dateKey;
        return;
      }

      // Check live inventory stock: keep only items that are still short
      const stillShort = [];
      for (const item of pending) {
        if (item.inventoryItemId) {
          const inv = await prisma.inventoryItem.findUnique({
            where: { id: item.inventoryItemId },
            select: { quantity: true },
          });
          if (inv && inv.quantity >= item.requestedQty) {
            continue; // Restocked by admin
          }
          if (inv) {
            item.availableQty = inv.quantity;
            item.shortageQty = Math.max(0, item.requestedQty - inv.quantity);
          }
        }
        stillShort.push(item);
      }

      writePendingShortages(stillShort);
      if (stillShort.length === 0) {
        lastSentDateKey = dateKey;
        return;
      }

      const baseEmails = await getRecipientEmails();
      const userEmails = stillShort.map((s) => s.requestedByEmail).filter(Boolean);
      const toEmails = [...new Set([...baseEmails, ...userEmails])];
      if (toEmails.length === 0) {
        lastSentDateKey = dateKey;
        return;
      }

      const result = await sendDailyShortageDigestEmail({
        toEmails,
        shortages: stillShort,
        dateLabel: now.toLocaleDateString("en-IN"),
      });

      if (result?.success) {
        lastSentDateKey = dateKey;
      }
    } catch (err) {
      console.error("[shortageEmailScheduler] 6 PM digest error:", err);
    }
  }, 60 * 1000);
}
