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

async function getRecipientEmails() {
  try {
    const dbSetting = await prisma.inventoryAlertSetting?.findUnique({ where: { id: "default" } });
    if (dbSetting) {
      const emails = [
        ...(Array.isArray(dbSetting.employeeEmails) ? dbSetting.employeeEmails : []),
        ...(Array.isArray(dbSetting.adminEmails) ? dbSetting.adminEmails : []),
      ];
      const cleaned = [...new Set(emails.map((e) => String(e || "").trim().toLowerCase()).filter(Boolean))];
      if (cleaned.length > 0) return cleaned;
    }
  } catch {}
  try {
    if (fs.existsSync(alertSettingsPath)) {
      const settings = JSON.parse(fs.readFileSync(alertSettingsPath, "utf8"));
      const emails = [
        ...(Array.isArray(settings.employeeEmails) ? settings.employeeEmails : []),
        ...(Array.isArray(settings.adminEmails) ? settings.adminEmails : []),
      ];
      return [...new Set(emails.map((e) => String(e || "").trim().toLowerCase()).filter(Boolean))];
    }
  } catch (err) {
    console.error("[shortageEmailScheduler] Failed to read alert-settings.json:", err);
  }
  return [];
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

export function startDailyShortageEmailScheduler() {
  setInterval(async () => {
    try {
      const now = new Date();
      const hour = now.getHours();
      const minute = now.getMinutes();
      if (hour !== 17 || minute !== 0) return;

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
