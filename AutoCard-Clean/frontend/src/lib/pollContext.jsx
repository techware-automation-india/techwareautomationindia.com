/**
 * pollContext.jsx
 * ---------------
 * Global silent-polling context.
 *
 * Polls the server every POLL_INTERVAL ms and broadcasts:
 *   - adminPendingCount  – total pending requests visible to admin
 *   - adminPendingItems  – list of pending requests for admin notification bell
 *   - empNotifications   – approved/rejected requests for employee notification bell
 *   - pollTick           – incrementing counter that components can watch to
 *                          re-fetch their own data (avoids central state bloat)
 *
 * Usage:
 *   Wrap <AppRoutes> with <PollProvider>.
 *   Inside any component: const { pollTick, adminPendingCount } = usePoll();
 *   Then put pollTick in a useEffect dependency array to auto-refresh.
 */

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiGet, getToken } from "./api.js";
import { getAuthUser } from "./auth.js";

const POLL_INTERVAL = 30000; // 30 seconds

const PollContext = createContext({
  pollTick: 0,
  adminPendingCount: 0,
  adminPendingItems: [],
  empNotifications: [],
  refreshPoll: () => {},
  markEmpNotificationsSeen: () => {},
});

export const usePoll = () => useContext(PollContext);

export const PollProvider = ({ children }) => {
  const [pollTick, setPollTick] = useState(0);
  const [adminPendingCount, setAdminPendingCount] = useState(0);
  const [adminPendingItems, setAdminPendingItems] = useState([]);
  const [empNotifications, setEmpNotifications] = useState([]);
  const mountedRef = useRef(true);
  const tickRef = useRef(0);
  const lastAdminPendingRef = useRef(null);
  const pollFnRef = useRef(null);

  const markEmpNotificationsSeen = useCallback((ids) => {
    setEmpNotifications((prev) => {
      try {
        const seen = JSON.parse(localStorage.getItem("emp_seen_notifications") || "[]");
        const toAdd = Array.isArray(ids) ? ids : prev.map((n) => n.id);
        if (toAdd.length === 0) return prev;
        const merged = [...new Set([...seen, ...toAdd])].slice(-100);
        localStorage.setItem("emp_seen_notifications", JSON.stringify(merged));
        return prev.filter((n) => !merged.includes(n.id));
      } catch {
        return prev;
      }
    });
  }, []);

  const refreshPoll = useCallback(() => {
    if (pollFnRef.current) pollFnRef.current();
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    const poll = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      // ── Guard: skip if no token or no user ──
      const token = getToken();
      const user = getAuthUser();
      if (!token || !user) return;

      try {
        const hasApprovalsAccess =
          user.role === "ADMIN" ||
          (Array.isArray(user.modules) && user.modules.includes("approvals")) ||
          (Array.isArray(user.allowedModules) && user.allowedModules.includes("approvals"));

        if (hasApprovalsAccess) {
          // ── Admin or Employee with Approvals access: count pending requests across all types ──
          const [requestData, approvedRequestData, leaveData, attendanceData] = await Promise.allSettled([
            apiGet("/requests?status=PENDING"),
            apiGet("/requests?status=APPROVED"),
            apiGet("/leave/admin/all?status=PENDING"),
            apiGet("/attendance/pending-approvals"),
          ]);

          const notFoundItems =
            approvedRequestData.status === "fulfilled"
              ? (approvedRequestData.value?.requests || [])
                  .filter(
                    (r) =>
                      r.reviewNote?.includes("[ITEM_NOT_FOUND]") &&
                      !r.reviewNote?.includes("[ITEM_FOUND]") &&
                      !r.reviewNote?.includes("[RESTOCKED_AVAILABLE]")
                  )
                  .map((r) => ({
                    ...r,
                    subject: `[Item Not Found] ${r.subject || "Request"}`,
                  }))
              : [];

          const items = [
            ...(requestData.status === "fulfilled" ? requestData.value?.requests || [] : []),
            ...notFoundItems,
            ...(leaveData.status === "fulfilled"
              ? (leaveData.value?.requests || []).map((r) => ({
                  id: `leave-${r.id}`,
                  subject: `${r.leaveType?.name || "Leave"} request`,
                  type: "LEAVE",
                  employee: { fullName: r.employee?.user?.fullName || "Employee" },
                }))
              : []),
            ...(attendanceData.status === "fulfilled"
              ? (attendanceData.value?.pendingRecords || []).map((r) => ({
                  id: `attendance-${r.id}`,
                  subject: "Attendance Approval",
                  type: "ATTENDANCE",
                  employee: { fullName: r.employee?.user?.fullName || "Employee" },
                }))
              : []),
          ];

          if (mountedRef.current) {
            setAdminPendingCount(items.length);
            setAdminPendingItems(items);
            if (lastAdminPendingRef.current !== null && items.length > lastAdminPendingRef.current) {
              const newCount = items.length - lastAdminPendingRef.current;
              const latest = items[0];
              const empName = latest?.employee?.fullName || "Employee";
              const reqType = latest?.subject || latest?.type || "Request";
              const msg =
                newCount === 1
                  ? `New ${reqType} from ${empName}`
                  : `New ${reqType} from ${empName} (+${newCount - 1} more)`;
              toast.info(msg, { duration: 2000 });
            }
            lastAdminPendingRef.current = items.length;
          }
        }
        if (user.role === "EMPLOYEE") {
          // ── Employee: collect approved/rejected notifications ──
          const [requestData, leaveData, attendanceData] = await Promise.allSettled([
            apiGet("/requests/my"),
            apiGet("/leave/my"),
            apiGet("/attendance/my-requests"),
          ]);

          const rosterData = await apiGet("/roster/my-notifications").catch(() => ({ entries: [] }));

          const all = [
            ...(requestData.status === "fulfilled" ? requestData.value?.requests || [] : []),
            ...(leaveData.status === "fulfilled"
              ? (leaveData.value?.requests || []).map((r) => ({
                  ...r,
                  subject: `${r.leaveType?.name || "Leave"} request`,
                  type: "LEAVE",
                }))
              : []),
            ...(attendanceData.status === "fulfilled"
              ? (attendanceData.value?.records || []).map((r) => ({
                  ...r,
                  subject: "Attendance request",
                  type: "ATTENDANCE",
                  status:
                    r.status === "APPROVED" || r.note?.toLowerCase().includes("approved")
                      ? "APPROVED"
                      : r.status === "REJECTED" || r.note?.toLowerCase().includes("rejected")
                      ? "REJECTED"
                      : "PENDING",
                  createdAt: r.createdAt || r.date || r.updatedAt,
                }))
              : []),
            ...(Array.isArray(rosterData?.entries)
              ? rosterData.entries.map((e) => ({
                  id: e.id,
                  subject: "Roster assignment",
                  type: "ROSTER",
                  status: "ASSIGNED",
                  createdAt: e.updatedAt || e.date,
                  description: `${e.shift?.name || "Shift assigned"}${e.location?.name ? ` · ${e.location.name}` : ""}`,
                }))
              : []),
          ];

          const seenIds = (() => {
            try {
              return JSON.parse(localStorage.getItem("emp_seen_notifications") || "[]");
            } catch {
              return [];
            }
          })();

          const toastedIds = (() => {
            try {
              return JSON.parse(localStorage.getItem("emp_toasted_approvals") || "[]");
            } catch {
              return [];
            }
          })();

          const filtered = all
            .filter((r) => 
              r.type === "ROSTER" || 
              ["APPROVED", "REJECTED"].includes(r.status) || 
              (r.reviewNote && (r.reviewNote.includes("[RESTOCKED_AVAILABLE]") || r.reviewNote.includes("[ON_HOLD]")))
            )
            .filter((r) => r.createdAt)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
            .filter((r) => !seenIds.includes(r.id))
            .slice(0, 10);

          const newlyNotified = filtered.filter(
            (r) =>
              (r.status === "APPROVED" || (r.reviewNote && r.reviewNote.includes("[ON_HOLD]"))) &&
              !toastedIds.includes(r.id)
          );
          if (newlyNotified.length > 0) {
            const newToasted = [...toastedIds];
            newlyNotified.slice(0, 3).forEach((r) => {
              const reqName = r.subject || "request";
              if (r.reviewNote && r.reviewNote.includes("[ON_HOLD]")) {
                toast.warning(`Your (${reqName}) request is on Hold`, {
                  duration: 2000,
                });
              } else {
                const approverName = r.reviewedBy?.fullName || "Admin";
                toast.success(`Your (${reqName}) request approved by ${approverName}`, {
                  duration: 2000,
                });
              }
              newToasted.push(r.id);
            });
            try {
              localStorage.setItem("emp_toasted_approvals", JSON.stringify(newToasted.slice(-100)));
            } catch {}
          }

          if (mountedRef.current) {
            setEmpNotifications(filtered);
          }
        }
      } catch {
        // Silent — never crash the app on poll failure
      }

      // Always increment tick so subscribed pages re-fetch their own data
      if (mountedRef.current) {
        tickRef.current += 1;
        setPollTick(tickRef.current);
      }
    };

    pollFnRef.current = poll;
    // Initial poll immediately
    poll();

    const intervalId = window.setInterval(poll, POLL_INTERVAL);

    return () => {
      mountedRef.current = false;
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <PollContext.Provider value={{ pollTick, adminPendingCount, adminPendingItems, empNotifications, refreshPoll, markEmpNotificationsSeen }}>
      {children}
    </PollContext.Provider>
  );
};
