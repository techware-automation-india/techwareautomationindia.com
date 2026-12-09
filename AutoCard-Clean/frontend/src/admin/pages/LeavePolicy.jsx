import { useEffect, useState } from "react";
import { ClipboardList, Loader2, RefreshCw, Plus, Pencil, Trash2, AlertTriangle, X, ArrowLeft, Users, Search } from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { apiGet, apiPost, apiPut, apiDelete } from "../../lib/api.js";
import { getCurrentAcademicYear, useAprilFirstRefresh } from "../../lib/academicYear.js";

const emptyForm = {
  name: "",
  code: "",
  daysPerYear: "",
  maxConsecutiveDays: "",
  minAdvanceNoticeDays: "",
  description: "",
  isPaid: true,
  isActive: true,
  requiresApproval: true,
};

const inputClass =
  "w-full px-4 py-2.5 rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition-shadow";

const LeavePolicy = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const backPath = location.pathname.startsWith("/employee") ? "/employee/leave-policy" : "/admin/leave-policy";
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [historyModal, setHistoryModal] = useState(null);
  const [showTeamPrevLeaveModal, setShowTeamPrevLeaveModal] = useState(false);
  const [teamEmployees, setTeamEmployees] = useState([]);
  const [submittingTeamPrevLeave, setSubmittingTeamPrevLeave] = useState(false);
  const [teamPrevForm, setTeamPrevForm] = useState({
    employeeId: "",
    leaveTypeId: "",
    startDate: "",
    endDate: "",
    reason: "",
  });

  const openTeamPrevLeaveModal = async () => {
    setShowTeamPrevLeaveModal(true);
    if (teamEmployees.length === 0) {
      try {
        const data = await apiGet(`/leave/admin/employee-balances?year=${selectedLeaveYear}`);
        setTeamEmployees(data.employees || []);
      } catch (err) {
        toast.error(err.message || "Failed to load team employees.");
      }
    }
  };

  const handleTeamPrevLeaveSubmit = async (e) => {
    e.preventDefault();
    if (!teamPrevForm.employeeId || !teamPrevForm.leaveTypeId || !teamPrevForm.startDate || !teamPrevForm.endDate) {
      toast.error("Please fill all required fields.");
      return;
    }
    setSubmittingTeamPrevLeave(true);
    try {
      const res = await apiPost("/leave/admin/apply-for-employee", teamPrevForm);
      toast.success(res?.message || "Team previous leave recorded!");
      setShowTeamPrevLeaveModal(false);
      setTeamPrevForm({ employeeId: "", leaveTypeId: "", startDate: "", endDate: "", reason: "" });
    } catch (err) {
      toast.error(err.message || "Failed to record team leave.");
    } finally {
      setSubmittingTeamPrevLeave(false);
    }
  };

  const openLeaveHistory = async (emp, balance) => {
    setHistoryModal({
      emp,
      balance,
      items: [],
      loading: true,
    });
    try {
      const employeeId = String(emp.id || "");
      const employeeCode = String(emp.employeeCode || emp.employeeId || "");
      const leaveTypeId = String(balance?.leaveTypeId || "");
      if ((!employeeId && !employeeCode) || !leaveTypeId) {
        throw new Error("Employee and leave type are required to load leave history.");
      }

      const params = new URLSearchParams({ leaveTypeId });
      params.set(employeeId ? "employeeId" : "employeeCode", employeeId || employeeCode);
      const res = await apiGet(`/leave/admin/history?${params.toString()}`);
      if (!Array.isArray(res?.requests)) {
        throw new Error("The leave history response was invalid.");
      }
      setHistoryModal({ emp, balance, items: res.requests, loading: false });
    } catch (err) {
      toast.error(err.message || "Failed to load leave history.");
      setHistoryModal((prev) => (prev ? { ...prev, items: [], loading: false } : null));
    }
  };
  const [showEmpLeavesModal, setShowEmpLeavesModal] = useState(false);
  const [empLeavesLoading, setEmpLeavesLoading] = useState(false);
  const [empLeavesData, setEmpLeavesData] = useState({ year: null, availableYears: [], leaveTypes: [], employees: [] });
  const [selectedLeaveYear, setSelectedLeaveYear] = useState(() => getCurrentAcademicYear());
  const [empSearch, setEmpSearch] = useState("");

  const openEmpLeavesModal = async (yearOverride) => {
    const targetYear = yearOverride ?? selectedLeaveYear;
    setShowEmpLeavesModal(true);
    setEmpLeavesLoading(true);
    try {
      const data = await apiGet(`/leave/admin/employee-balances?year=${targetYear}`);
      setEmpLeavesData({
        year: data.year,
        availableYears: data.availableYears || [targetYear],
        leaveTypes: data.leaveTypes || [],
        employees: data.employees || [],
      });
    } catch (err) {
      toast.error(err.message || "Failed to load employee leave list.");
    } finally {
      setEmpLeavesLoading(false);
    }
  };

  const load = async () => {
    try {
      const data = await apiGet("/leave-types");
      setLeaveTypes(data.leaveTypes);
    } catch (err) {
      toast.error(err.message || "Failed to load leave types.");
    } finally {
      setLoading(false);
    }
  };

  const refresh = () => {
    setLoading(true);
    load();
  };

  useEffect(() => {
    (async () => {
      await load();
    })();
  }, []);

  useAprilFirstRefresh((newYear) => {
    setSelectedLeaveYear(newYear);
    load();
    if (showEmpLeavesModal) {
      openEmpLeavesModal(newYear);
    }
  });

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
  };

  const startEdit = (lt) => {
    setEditingId(lt.id);
    setForm({
      name: lt.name,
      code: lt.code,
      daysPerYear: String(lt.daysPerYear),
      maxConsecutiveDays: lt.maxConsecutiveDays != null ? String(lt.maxConsecutiveDays) : "",
      minAdvanceNoticeDays: lt.minAdvanceNoticeDays != null ? String(lt.minAdvanceNoticeDays) : "",
      description: lt.description || "",
      isPaid: lt.isPaid,
      isActive: lt.isActive,
      requiresApproval: lt.requiresApproval ?? true,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    const payload = {
      name: form.name,
      code: form.code,
      daysPerYear: form.daysPerYear,
      maxConsecutiveDays: form.maxConsecutiveDays !== "" ? Number(form.maxConsecutiveDays) : 0,
      minAdvanceNoticeDays: form.minAdvanceNoticeDays !== "" ? Number(form.minAdvanceNoticeDays) : 0,
      description: form.description || undefined,
      isPaid: form.isPaid,
      isActive: form.isActive,
      requiresApproval: form.requiresApproval,
    };
    try {
      if (editingId) {
        await apiPut(`/leave-types/${editingId}`, payload);
        toast.success("Leave type updated.");
      } else {
        await apiPost("/leave-types", payload);
        toast.success("Leave type created.");
      }
      resetForm();
      refresh();
    } catch (err) {
      toast.error(err.message || "Failed to save leave type.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiDelete(`/leave-types/${deleteTarget.id}`);
      toast.success(`"${deleteTarget.name}" deleted.`);
      if (editingId === deleteTarget.id) resetForm();
      setDeleteTarget(null);
      refresh();
    } catch (err) {
      toast.error(err.message || "Failed to delete leave type.");
    } finally {
      setDeleting(false);
    }
  };

  if (showEmpLeavesModal) {
    const filteredEmployees = empLeavesData.employees.filter((emp) => {
      const q = empSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        (emp.employeeId || "").toLowerCase().includes(q) ||
        (emp.department || "").toLowerCase().includes(q)
      );
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowEmpLeavesModal(false)}
              className="rounded-lg border border-border p-2 text-muted-foreground hover:bg-secondary"
              aria-label="Back to Leave Policy"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Users className="h-6 w-6 text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="font-display text-2xl font-bold">All Employees Leave List</h1>
                {empLeavesData.year && (
                  <select
                    value={selectedLeaveYear}
                    onChange={(e) => {
                      const yr = Number(e.target.value);
                      setSelectedLeaveYear(yr);
                      openEmpLeavesModal(yr);
                    }}
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20 focus:outline-none cursor-pointer"
                  >
                    {(empLeavesData.availableYears?.length ? empLeavesData.availableYears : [empLeavesData.year]).map((yr) => (
                      <option key={yr} value={yr}>
                        AY {yr}-{String(yr + 1).slice(-2)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Overview of used and remaining leave balances across all active leave types.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-background border border-border card-shadow overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-secondary/20 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search by name, ID, or department..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {empLeavesData.leaveTypes.map((lt) => (
                <span
                  key={lt.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-background border border-border text-foreground"
                >
                  <span className="font-bold text-primary">{lt.code}</span>
                  <span className="text-muted-foreground">({lt.daysPerYear}d)</span>
                </span>
              ))}
              <span className="text-xs font-medium text-muted-foreground ml-1">
                {filteredEmployees.length} employees
              </span>
            </div>
          </div>

          <div className="p-6">
            {empLeavesLoading ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <span className="text-sm font-medium">Loading employee leave balances...</span>
              </div>
            ) : empLeavesData.leaveTypes.length === 0 ? (
              <div className="text-center py-16 text-sm text-muted-foreground">
                No active leave types found. Create a leave type first.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-background">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-gradient-to-b from-secondary/80 to-secondary/40 border-b-2 border-border">
                    <tr className="divide-x divide-border/50">
                      <th className="px-5 py-3.5 text-left whitespace-nowrap">
                        <div className="text-xs font-bold uppercase tracking-wider text-foreground">Employee</div>
                        <div className="text-[11px] font-normal text-muted-foreground mt-0.5">Name, ID &amp; Department</div>
                      </th>
                      {empLeavesData.leaveTypes.map((lt) => (
                        <th key={lt.id} className="px-4 py-3.5 text-center whitespace-nowrap min-w-[140px]">
                          <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/20">
                            <span className="text-xs font-bold text-primary">{lt.code}</span>
                            <span className="text-[11px] font-medium text-primary/75">• {lt.daysPerYear}d</span>
                          </div>
                          <div className="text-[11px] font-medium text-muted-foreground mt-1 truncate max-w-[130px] mx-auto" title={lt.name}>
                            {lt.name}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredEmployees.map((emp) => {
                      const initials = emp.name
                        .split(" ")
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase();
                      return (
                        <tr key={emp.id} className="hover:bg-secondary/25 transition-colors">
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary font-semibold text-xs flex items-center justify-center shrink-0">
                                {initials || "U"}
                              </div>
                              <div>
                                <div className="font-semibold text-foreground">{emp.name}</div>
                                <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                                  <span>{emp.employeeId}</span>
                                  {emp.department && (
                                    <>
                                      <span>•</span>
                                      <span className="text-foreground/70">{emp.department}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          {emp.balances.map((b) => {
                            const pct = b.allocated > 0 ? Math.min(100, Math.round((b.used / b.allocated) * 100)) : 0;
                            const barColor =
                              pct >= 100 ? "bg-destructive" : pct >= 60 ? "bg-amber-500" : "bg-emerald-500";
                            return (
                              <td
                                key={b.leaveTypeId}
                                onClick={() => openLeaveHistory(emp, b)}
                                title="Click to view leave history"
                                className="px-4 py-3.5 text-center whitespace-nowrap cursor-pointer hover:bg-secondary/50 transition-colors"
                              >
                                <div className="inline-flex flex-col items-center w-24">
                                  <div className="flex items-baseline gap-1">
                                    <span className="font-bold text-foreground text-sm">{b.used}</span>
                                    <span className="text-[11px] text-muted-foreground">used</span>
                                  </div>
                                  <div className="w-full h-1.5 rounded-full bg-secondary overflow-hidden my-1.5">
                                    <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                                  </div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {b.remaining} / {b.allocated} left
                                  </div>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {historyModal && (
            <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-xl max-w-4xl w-full max-h-[85vh] overflow-hidden flex flex-col">
                <div className="flex items-center justify-between p-4 border-b border-border bg-secondary/20">
                  <div>
                    <h3 className="font-bold text-base text-foreground">
                      {historyModal.emp?.fullName || historyModal.emp?.name || "Employee"} — Leave History
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {historyModal.balance?.leaveTypeName || historyModal.balance?.code || "Leave"} • {historyModal.balance?.used ?? 0} used / {historyModal.balance?.allocated ?? 0} allocated
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistoryModal(null)}
                    className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="p-4 overflow-y-auto flex-1">
                  {historyModal.loading ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">Loading leave history...</div>
                  ) : historyModal.items.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">No leave history found for this leave type.</div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-border bg-secondary/30 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            <th className="px-3 py-2.5">S.No</th>
                            <th className="px-3 py-2.5">Request Create Date</th>
                            <th className="px-3 py-2.5">From Date</th>
                            <th className="px-3 py-2.5">To Date</th>
                            <th className="px-3 py-2.5">Days</th>
                            <th className="px-3 py-2.5">Reason</th>
                            <th className="px-3 py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {historyModal.items.map((lr, idx) => (
                            <tr key={lr.id || idx} className="hover:bg-secondary/20">
                              <td className="px-3 py-2.5 font-medium text-muted-foreground">{idx + 1}</td>
                              <td className="px-3 py-2.5 text-foreground whitespace-nowrap">
                                {lr.createdAt ? new Date(lr.createdAt).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.startDate ? new Date(lr.startDate).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.endDate ? new Date(lr.endDate).toLocaleDateString("en-IN") : lr.startDate ? new Date(lr.startDate).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.days ?? lr.totalDays ?? "—"} day(s)
                              </td>
                              <td className="px-3 py-2.5 text-muted-foreground max-w-[200px] break-words">
                                {lr.reason || lr.comment || "—"}
                              </td>
                              <td className="px-3 py-2.5">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    lr.status === "APPROVED"
                                      ? "bg-emerald-100 text-emerald-700"
                                      : lr.status === "REJECTED"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-amber-100 text-amber-700"
                                  }`}
                                >
                                  {lr.status || "PENDING"}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => navigate(backPath)} className="rounded-lg border border-border p-2 text-muted-foreground hover:bg-secondary" aria-label="Back">
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
          <ClipboardList className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold">Leave Policy</h1>
          <p className="text-sm text-muted-foreground">Define leave types, annual allowances, and rules.</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openTeamPrevLeaveModal}
            className="inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm font-semibold text-primary hover:bg-primary/15 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Team Previous Leave
          </button>
          <button
            type="button"
            onClick={openEmpLeavesModal}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors"
          >
            <Users className="h-4 w-4" />
            Employee Leave List
          </button>
        </div>
      </div>

      {/* Create / edit form */}
      <div className="rounded-2xl bg-background border border-border card-shadow p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-semibold">
            {editingId ? "Edit Leave Type" : "Add Leave Type"}
          </h2>
          {editingId && (
            <button onClick={resetForm} className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1">
              <X className="h-4 w-4" /> Cancel edit
            </button>
          )}
        </div>
        <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="text-sm font-medium mb-1.5 block">Name <span className="text-destructive">*</span></label>
            <input className={inputClass} value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} maxLength={80} placeholder="e.g. Annual Leave" required />
          </div>
          <div>
            <label className="text-sm font-medium mb-1.5 block">Code <span className="text-destructive">*</span></label>
            <input className={inputClass} value={form.code} onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))} pattern="[A-Za-z0-9_\-]+" title="Letters, numbers, _ or - only" maxLength={20} placeholder="e.g. AL" required />
          </div>
          <div>
            <label className="text-sm font-medium mb-1.5 block">Days Per Year <span className="text-destructive">*</span></label>
            <input type="number" className={inputClass} value={form.daysPerYear} onChange={(e) => setForm((p) => ({ ...p, daysPerYear: e.target.value }))} min={0} max={365} placeholder="e.g. 20" required />
          </div>
          <div>
            <label className="text-sm font-medium mb-1.5 block">
              Max Consecutive Days
              <span className="ml-1 text-xs text-muted-foreground font-normal">(0 = no limit)</span>
            </label>
            <input
              type="number"
              className={inputClass}
              value={form.maxConsecutiveDays}
              onChange={(e) => setForm((p) => ({ ...p, maxConsecutiveDays: e.target.value }))}
              min={0}
              max={365}
              placeholder="e.g. 3 (max 3 days at a time)"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1.5 block">
              Min Advance Notice Days
              <span className="ml-1 text-xs text-muted-foreground font-normal">(0 = same day ok)</span>
            </label>
            <input
              type="number"
              className={inputClass}
              value={form.minAdvanceNoticeDays}
              onChange={(e) => setForm((p) => ({ ...p, minAdvanceNoticeDays: e.target.value }))}
              min={0}
              max={365}
              placeholder="e.g. 2 (apply 2 days before)"
            />
          </div>
          <div className="flex items-end gap-6 pb-1">
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input type="checkbox" className="rounded border-border" checked={form.isPaid} onChange={(e) => setForm((p) => ({ ...p, isPaid: e.target.checked }))} />
              Paid leave
            </label>
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input type="checkbox" className="rounded border-border" checked={form.isActive} onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))} />
              Active
            </label>
            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
              <input type="checkbox" className="rounded border-border" checked={form.requiresApproval} onChange={(e) => setForm((p) => ({ ...p, requiresApproval: e.target.checked }))} />
              Requires Approval
            </label>
          </div>
          <div className="sm:col-span-2">
            <label className="text-sm font-medium mb-1.5 block">Description</label>
            <textarea className={inputClass + " resize-none"} rows={2} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} maxLength={300} placeholder="Optional notes about this leave type" />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" disabled={saving} className="cta-gradient text-white font-semibold px-6 py-2.5 rounded-lg hover:opacity-90 transition-opacity flex items-center justify-center gap-2 text-sm disabled:opacity-60 disabled:cursor-not-allowed">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editingId ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {saving ? "Saving..." : editingId ? "Update Leave Type" : "Add Leave Type"}
            </button>
          </div>
        </form>
      </div>

      {/* List */}
      <div className="rounded-2xl bg-background border border-border card-shadow overflow-hidden">
        <div className="flex items-center justify-between p-6 border-b border-border">
          <h2 className="font-display text-lg font-semibold">Leave Types</h2>
          <button onClick={refresh} className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1.5 transition-colors">
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        </div>

        {loading ? (
          <div className="p-12 flex items-center justify-center text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading...
          </div>
        ) : leaveTypes.length === 0 ? (
          <div className="p-12 text-center text-sm text-muted-foreground">No leave types yet. Add one above.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground border-b border-border">
                  <th className="px-6 py-3 font-medium">Name</th>
                  <th className="px-6 py-3 font-medium">Code</th>
                  <th className="px-6 py-3 font-medium">Days/Year</th>
                  <th className="px-6 py-3 font-medium">Paid</th>
                  <th className="px-6 py-3 font-medium">Approval</th>
                  <th className="px-6 py-3 font-medium">Status</th>
                  <th className="px-6 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {leaveTypes.map((lt) => (
                  <tr key={lt.id} className="border-b border-border last:border-0 hover:bg-secondary/40 transition-colors">
                    <td className="px-6 py-3 font-medium">{lt.name}</td>
                    <td className="px-6 py-3 text-muted-foreground">{lt.code}</td>
                    <td className="px-6 py-3 text-muted-foreground">{lt.daysPerYear}</td>
                    <td className="px-6 py-3">
                      <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${lt.isPaid ? "bg-emerald-100 text-emerald-700" : "bg-secondary text-muted-foreground"}`}>
                        {lt.isPaid ? "Paid" : "Unpaid"}
                      </span>
                    </td>
                    <td className="px-6 py-3">
                      {(lt.requiresApproval ?? true) ? (
                        <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-amber-100 text-amber-700">
                          Requires Approval
                        </span>
                      ) : (
                        <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-blue-100 text-blue-700">
                          Auto Approved
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-3">
                      <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${lt.isActive ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                        {lt.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-right whitespace-nowrap">
                      <button onClick={() => startEdit(lt)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium text-muted-foreground hover:bg-secondary transition-colors" title="Edit">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button onClick={() => setDeleteTarget(lt)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors" title="Delete">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-foreground/50" onClick={() => !deleting && setDeleteTarget(null)} />
          <div className="relative bg-background rounded-2xl border border-border shadow-xl w-full max-w-md p-6">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-full bg-destructive/10 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5.5 w-5.5 text-destructive" />
              </div>
              <div className="flex-1">
                <h3 className="font-display text-lg font-bold">Delete Leave Type</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Are you sure you want to delete <span className="font-semibold text-foreground">{deleteTarget.name}</span>? This cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 mt-6">
              <button onClick={() => setDeleteTarget(null)} disabled={deleting} className="px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-secondary transition-colors disabled:opacity-60">
                Cancel
              </button>
              <button onClick={confirmDelete} disabled={deleting} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-destructive text-destructive-foreground text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-60">
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showEmpLeavesModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={() => setShowEmpLeavesModal(false)}>
          <div className="w-full max-w-6xl max-h-[88vh] flex flex-col rounded-2xl bg-background border border-border shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-border bg-gradient-to-r from-primary/5 via-background to-background">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                  <Users className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="font-display text-lg font-bold text-foreground">All Employees Leave List</h3>
                    {empLeavesData.year && (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20">
                        AY {empLeavesData.year}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Overview of used and remaining leave balances across all active leave types
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowEmpLeavesModal(false)}
                className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Search & Leave Type Summary Bar */}
            <div className="px-6 py-3.5 border-b border-border bg-secondary/20 flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  placeholder="Search by name, ID, or department..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {empLeavesData.leaveTypes.map((lt) => (
                  <span
                    key={lt.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-background border border-border text-foreground"
                  >
                    <span className="font-bold text-primary">{lt.code}</span>
                    <span className="text-muted-foreground">({lt.daysPerYear}d)</span>
                  </span>
                ))}
                <span className="text-xs font-medium text-muted-foreground ml-1">
                  {empLeavesData.employees.filter((emp) => {
                    const q = empSearch.trim().toLowerCase();
                    if (!q) return true;
                    if (showEmpLeavesModal) {
    const filteredEmployees = empLeavesData.employees.filter((emp) => {
      const q = empSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        (emp.employeeId || "").toLowerCase().includes(q) ||
        (emp.department || "").toLowerCase().includes(q)
      );
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowEmpLeavesModal(false)}
              className="rounded-lg border border-border p-2 text-muted-foreground hover:bg-secondary"
              aria-label="Back to Leave Policy"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Users className="h-6 w-6 text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="font-display text-2xl font-bold">All Employees Leave List</h1>
                {empLeavesData.year && (
                  <select
                    value={selectedLeaveYear}
                    onChange={(e) => {
                      const yr = Number(e.target.value);
                      setSelectedLeaveYear(yr);
                      openEmpLeavesModal(yr);
                    }}
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20 focus:outline-none cursor-pointer"
                  >
                    {(empLeavesData.availableYears?.length ? empLeavesData.availableYears : [empLeavesData.year]).map((yr) => (
                      <option key={yr} value={yr}>
                        AY {yr}-{String(yr + 1).slice(-2)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Overview of used and remaining leave balances across all active leave types.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-background border border-border card-shadow overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-secondary/20 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search by name, ID, or department..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {empLeavesData.leaveTypes.map((lt) => (
                <span
                  key={lt.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-background border border-border text-foreground"
                >
                  <span className="font-bold text-primary">{lt.code}</span>
                  <span className="text-muted-foreground">({lt.daysPerYear}d)</span>
                </span>
              ))}
              <span className="text-xs font-medium text-muted-foreground ml-1">
                {filteredEmployees.length} employees
              </span>
            </div>
          </div>

          <div className="p-6">
            {empLeavesLoading ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <span className="text-sm font-medium">Loading employee leave balances...</span>
              </div>
            ) : empLeavesData.leaveTypes.length === 0 ? (
              <div className="text-center py-16 text-sm text-muted-foreground">
                No active leave types found. Create a leave type first.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-background">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-gradient-to-b from-secondary/80 to-secondary/40 border-b-2 border-border">
                    <tr className="divide-x divide-border/50">
                      <th className="px-5 py-3.5 text-left whitespace-nowrap">
                        <div className="text-xs font-bold uppercase tracking-wider text-foreground">Employee</div>
                        <div className="text-[11px] font-normal text-muted-foreground mt-0.5">Name, ID &amp; Department</div>
                      </th>
                      {empLeavesData.leaveTypes.map((lt) => (
                        <th key={lt.id} className="px-4 py-3.5 text-center whitespace-nowrap min-w-[140px]">
                          <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/20">
                            <span className="text-xs font-bold text-primary">{lt.code}</span>
                            <span className="text-[11px] font-medium text-primary/75">• {lt.daysPerYear}d</span>
                          </div>
                          <div className="text-[11px] font-medium text-muted-foreground mt-1 truncate max-w-[130px] mx-auto" title={lt.name}>
                            {lt.name}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredEmployees.map((emp) => {
                      const initials = emp.name
                        .split(" ")
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase();
                      return (
                        <tr key={emp.id} className="hover:bg-secondary/25 transition-colors">
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary font-semibold text-xs flex items-center justify-center shrink-0">
                                {initials || "U"}
                              </div>
                              <div>
                                <div className="font-semibold text-foreground">{emp.name}</div>
                                <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                                  <span>{emp.employeeId}</span>
                                  {emp.department && (
                                    <>
                                      <span>•</span>
                                      <span className="text-foreground/70">{emp.department}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          {emp.balances.map((b) => {
                            const pct = b.allocated > 0 ? Math.min(100, Math.round((b.used / b.allocated) * 100)) : 0;
                            const barColor =
                              pct >= 100 ? "bg-destructive" : pct >= 60 ? "bg-amber-500" : "bg-emerald-500";
                            return (
                              <td
                                key={b.leaveTypeId}
                                onClick={() => openLeaveHistory(emp, b)}
                                title="Click to view leave history"
                                className="px-4 py-3.5 text-center whitespace-nowrap cursor-pointer hover:bg-secondary/50 transition-colors"
                              >
                                <div className="inline-flex flex-col items-center w-24">
                                  <div className="flex items-baseline gap-1">
                                    <span className="font-bold text-foreground text-sm">{b.used}</span>
                                    <span className="text-[11px] text-muted-foreground">used</span>
                                  </div>
                                  <div className="w-full h-1.5 rounded-full bg-secondary overflow-hidden my-1.5">
                                    <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                                  </div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {b.remaining} / {b.allocated} left
                                  </div>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {historyModal && (
            <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-xl max-w-4xl w-full max-h-[85vh] overflow-hidden flex flex-col">
                <div className="flex items-center justify-between p-4 border-b border-border bg-secondary/20">
                  <div>
                    <h3 className="font-bold text-base text-foreground">
                      {historyModal.emp?.fullName || historyModal.emp?.name || "Employee"} — Leave History
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {historyModal.balance?.leaveTypeName || historyModal.balance?.code || "Leave"} • {historyModal.balance?.used ?? 0} used / {historyModal.balance?.allocated ?? 0} allocated
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistoryModal(null)}
                    className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="p-4 overflow-y-auto flex-1">
                  {historyModal.loading ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">Loading leave history...</div>
                  ) : historyModal.items.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">No leave history found for this leave type.</div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-border bg-secondary/30 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            <th className="px-3 py-2.5">S.No</th>
                            <th className="px-3 py-2.5">Request Create Date</th>
                            <th className="px-3 py-2.5">From Date</th>
                            <th className="px-3 py-2.5">To Date</th>
                            <th className="px-3 py-2.5">Days</th>
                            <th className="px-3 py-2.5">Reason</th>
                            <th className="px-3 py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {historyModal.items.map((lr, idx) => (
                            <tr key={lr.id || idx} className="hover:bg-secondary/20">
                              <td className="px-3 py-2.5 font-medium text-muted-foreground">{idx + 1}</td>
                              <td className="px-3 py-2.5 text-foreground whitespace-nowrap">
                                {lr.createdAt ? new Date(lr.createdAt).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.startDate ? new Date(lr.startDate).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.endDate ? new Date(lr.endDate).toLocaleDateString("en-IN") : lr.startDate ? new Date(lr.startDate).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.days ?? lr.totalDays ?? "—"} day(s)
                              </td>
                              <td className="px-3 py-2.5 text-muted-foreground max-w-[200px] break-words">
                                {lr.reason || lr.comment || "—"}
                              </td>
                              <td className="px-3 py-2.5">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    lr.status === "APPROVED"
                                      ? "bg-emerald-100 text-emerald-700"
                                      : lr.status === "REJECTED"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-amber-100 text-amber-700"
                                  }`}
                                >
                                  {lr.status || "PENDING"}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
                      emp.name.toLowerCase().includes(q) ||
                      (emp.employeeId || "").toLowerCase().includes(q) ||
                      (emp.department || "").toLowerCase().includes(q)
                    );
                  }).length}{" "}
                  employees
                </span>
              </div>
            </div>

            {/* Table Body */}
            <div className="flex-1 overflow-auto p-6">
              {empLeavesLoading ? (
                <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
                  <Loader2 className="h-7 w-7 animate-spin text-primary" />
                  <span className="text-sm font-medium">Loading employee leave balances...</span>
                </div>
              ) : empLeavesData.leaveTypes.length === 0 ? (
                <div className="text-center py-16 text-sm text-muted-foreground">
                  No active leave types found. Create a leave type first.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border bg-background">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead className="bg-secondary/60 text-xs uppercase text-muted-foreground border-b border-border sticky top-0 z-10">
                      <tr>
                        <th className="px-4 py-3.5 font-semibold whitespace-nowrap sticky left-0 bg-secondary/95 backdrop-blur-xs z-20 border-r border-border/60">
                          Employee
                        </th>
                        {empLeavesData.leaveTypes.map((lt) => (
                          <th key={lt.id} className="px-4 py-3.5 font-semibold text-center whitespace-nowrap min-w-[130px]">
                            <div className="inline-flex items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded bg-primary/10 text-primary font-bold text-xs">{lt.code}</span>
                            </div>
                            <div className="text-[11px] font-normal normal-case text-muted-foreground mt-1">{lt.name}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {empLeavesData.employees
                        .filter((emp) => {
                          const q = empSearch.trim().toLowerCase();
                          if (!q) return true;
                          if (showEmpLeavesModal) {
    const filteredEmployees = empLeavesData.employees.filter((emp) => {
      const q = empSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        (emp.employeeId || "").toLowerCase().includes(q) ||
        (emp.department || "").toLowerCase().includes(q)
      );
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowEmpLeavesModal(false)}
              className="rounded-lg border border-border p-2 text-muted-foreground hover:bg-secondary"
              aria-label="Back to Leave Policy"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Users className="h-6 w-6 text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="font-display text-2xl font-bold">All Employees Leave List</h1>
                {empLeavesData.year && (
                  <select
                    value={selectedLeaveYear}
                    onChange={(e) => {
                      const yr = Number(e.target.value);
                      setSelectedLeaveYear(yr);
                      openEmpLeavesModal(yr);
                    }}
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20 focus:outline-none cursor-pointer"
                  >
                    {(empLeavesData.availableYears?.length ? empLeavesData.availableYears : [empLeavesData.year]).map((yr) => (
                      <option key={yr} value={yr}>
                        AY {yr}-{String(yr + 1).slice(-2)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Overview of used and remaining leave balances across all active leave types.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-background border border-border card-shadow overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-secondary/20 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search by name, ID, or department..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {empLeavesData.leaveTypes.map((lt) => (
                <span
                  key={lt.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-background border border-border text-foreground"
                >
                  <span className="font-bold text-primary">{lt.code}</span>
                  <span className="text-muted-foreground">({lt.daysPerYear}d)</span>
                </span>
              ))}
              <span className="text-xs font-medium text-muted-foreground ml-1">
                {filteredEmployees.length} employees
              </span>
            </div>
          </div>

          <div className="p-6">
            {empLeavesLoading ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <span className="text-sm font-medium">Loading employee leave balances...</span>
              </div>
            ) : empLeavesData.leaveTypes.length === 0 ? (
              <div className="text-center py-16 text-sm text-muted-foreground">
                No active leave types found. Create a leave type first.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-background">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-gradient-to-b from-secondary/80 to-secondary/40 border-b-2 border-border">
                    <tr className="divide-x divide-border/50">
                      <th className="px-5 py-3.5 text-left whitespace-nowrap">
                        <div className="text-xs font-bold uppercase tracking-wider text-foreground">Employee</div>
                        <div className="text-[11px] font-normal text-muted-foreground mt-0.5">Name, ID &amp; Department</div>
                      </th>
                      {empLeavesData.leaveTypes.map((lt) => (
                        <th key={lt.id} className="px-4 py-3.5 text-center whitespace-nowrap min-w-[140px]">
                          <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/20">
                            <span className="text-xs font-bold text-primary">{lt.code}</span>
                            <span className="text-[11px] font-medium text-primary/75">• {lt.daysPerYear}d</span>
                          </div>
                          <div className="text-[11px] font-medium text-muted-foreground mt-1 truncate max-w-[130px] mx-auto" title={lt.name}>
                            {lt.name}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredEmployees.map((emp) => {
                      const initials = emp.name
                        .split(" ")
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase();
                      return (
                        <tr key={emp.id} className="hover:bg-secondary/25 transition-colors">
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary font-semibold text-xs flex items-center justify-center shrink-0">
                                {initials || "U"}
                              </div>
                              <div>
                                <div className="font-semibold text-foreground">{emp.name}</div>
                                <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                                  <span>{emp.employeeId}</span>
                                  {emp.department && (
                                    <>
                                      <span>•</span>
                                      <span className="text-foreground/70">{emp.department}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          {emp.balances.map((b) => {
                            const pct = b.allocated > 0 ? Math.min(100, Math.round((b.used / b.allocated) * 100)) : 0;
                            const barColor =
                              pct >= 100 ? "bg-destructive" : pct >= 60 ? "bg-amber-500" : "bg-emerald-500";
                            return (
                              <td
                                key={b.leaveTypeId}
                                onClick={() => openLeaveHistory(emp, b)}
                                title="Click to view leave history"
                                className="px-4 py-3.5 text-center whitespace-nowrap cursor-pointer hover:bg-secondary/50 transition-colors"
                              >
                                <div className="inline-flex flex-col items-center w-24">
                                  <div className="flex items-baseline gap-1">
                                    <span className="font-bold text-foreground text-sm">{b.used}</span>
                                    <span className="text-[11px] text-muted-foreground">used</span>
                                  </div>
                                  <div className="w-full h-1.5 rounded-full bg-secondary overflow-hidden my-1.5">
                                    <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                                  </div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {b.remaining} / {b.allocated} left
                                  </div>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {historyModal && (
            <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-xl max-w-4xl w-full max-h-[85vh] overflow-hidden flex flex-col">
                <div className="flex items-center justify-between p-4 border-b border-border bg-secondary/20">
                  <div>
                    <h3 className="font-bold text-base text-foreground">
                      {historyModal.emp?.fullName || historyModal.emp?.name || "Employee"} — Leave History
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {historyModal.balance?.leaveTypeName || historyModal.balance?.code || "Leave"} • {historyModal.balance?.used ?? 0} used / {historyModal.balance?.allocated ?? 0} allocated
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistoryModal(null)}
                    className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="p-4 overflow-y-auto flex-1">
                  {historyModal.loading ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">Loading leave history...</div>
                  ) : historyModal.items.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">No leave history found for this leave type.</div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-border bg-secondary/30 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            <th className="px-3 py-2.5">S.No</th>
                            <th className="px-3 py-2.5">Request Create Date</th>
                            <th className="px-3 py-2.5">From Date</th>
                            <th className="px-3 py-2.5">To Date</th>
                            <th className="px-3 py-2.5">Days</th>
                            <th className="px-3 py-2.5">Reason</th>
                            <th className="px-3 py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {historyModal.items.map((lr, idx) => (
                            <tr key={lr.id || idx} className="hover:bg-secondary/20">
                              <td className="px-3 py-2.5 font-medium text-muted-foreground">{idx + 1}</td>
                              <td className="px-3 py-2.5 text-foreground whitespace-nowrap">
                                {lr.createdAt ? new Date(lr.createdAt).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.startDate ? new Date(lr.startDate).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.endDate ? new Date(lr.endDate).toLocaleDateString("en-IN") : lr.startDate ? new Date(lr.startDate).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.days ?? lr.totalDays ?? "—"} day(s)
                              </td>
                              <td className="px-3 py-2.5 text-muted-foreground max-w-[200px] break-words">
                                {lr.reason || lr.comment || "—"}
                              </td>
                              <td className="px-3 py-2.5">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    lr.status === "APPROVED"
                                      ? "bg-emerald-100 text-emerald-700"
                                      : lr.status === "REJECTED"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-amber-100 text-amber-700"
                                  }`}
                                >
                                  {lr.status || "PENDING"}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
                            emp.name.toLowerCase().includes(q) ||
                            (emp.employeeId || "").toLowerCase().includes(q) ||
                            (emp.department || "").toLowerCase().includes(q)
                          );
                        })
                        .map((emp) => {
                          const initials = emp.name
                            .split(" ")
                            .map((n) => n[0])
                            .slice(0, 2)
                            .join("")
                            .toUpperCase();
                          if (showEmpLeavesModal) {
    const filteredEmployees = empLeavesData.employees.filter((emp) => {
      const q = empSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        (emp.employeeId || "").toLowerCase().includes(q) ||
        (emp.department || "").toLowerCase().includes(q)
      );
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowEmpLeavesModal(false)}
              className="rounded-lg border border-border p-2 text-muted-foreground hover:bg-secondary"
              aria-label="Back to Leave Policy"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Users className="h-6 w-6 text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="font-display text-2xl font-bold">All Employees Leave List</h1>
                {empLeavesData.year && (
                  <select
                    value={selectedLeaveYear}
                    onChange={(e) => {
                      const yr = Number(e.target.value);
                      setSelectedLeaveYear(yr);
                      openEmpLeavesModal(yr);
                    }}
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20 focus:outline-none cursor-pointer"
                  >
                    {(empLeavesData.availableYears?.length ? empLeavesData.availableYears : [empLeavesData.year]).map((yr) => (
                      <option key={yr} value={yr}>
                        AY {yr}-{String(yr + 1).slice(-2)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Overview of used and remaining leave balances across all active leave types.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-background border border-border card-shadow overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-secondary/20 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search by name, ID, or department..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {empLeavesData.leaveTypes.map((lt) => (
                <span
                  key={lt.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-background border border-border text-foreground"
                >
                  <span className="font-bold text-primary">{lt.code}</span>
                  <span className="text-muted-foreground">({lt.daysPerYear}d)</span>
                </span>
              ))}
              <span className="text-xs font-medium text-muted-foreground ml-1">
                {filteredEmployees.length} employees
              </span>
            </div>
          </div>

          <div className="p-6">
            {empLeavesLoading ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <span className="text-sm font-medium">Loading employee leave balances...</span>
              </div>
            ) : empLeavesData.leaveTypes.length === 0 ? (
              <div className="text-center py-16 text-sm text-muted-foreground">
                No active leave types found. Create a leave type first.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-background">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-gradient-to-b from-secondary/80 to-secondary/40 border-b-2 border-border">
                    <tr className="divide-x divide-border/50">
                      <th className="px-5 py-3.5 text-left whitespace-nowrap">
                        <div className="text-xs font-bold uppercase tracking-wider text-foreground">Employee</div>
                        <div className="text-[11px] font-normal text-muted-foreground mt-0.5">Name, ID &amp; Department</div>
                      </th>
                      {empLeavesData.leaveTypes.map((lt) => (
                        <th key={lt.id} className="px-4 py-3.5 text-center whitespace-nowrap min-w-[140px]">
                          <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/20">
                            <span className="text-xs font-bold text-primary">{lt.code}</span>
                            <span className="text-[11px] font-medium text-primary/75">• {lt.daysPerYear}d</span>
                          </div>
                          <div className="text-[11px] font-medium text-muted-foreground mt-1 truncate max-w-[130px] mx-auto" title={lt.name}>
                            {lt.name}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredEmployees.map((emp) => {
                      const initials = emp.name
                        .split(" ")
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase();
                      return (
                        <tr key={emp.id} className="hover:bg-secondary/25 transition-colors">
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary font-semibold text-xs flex items-center justify-center shrink-0">
                                {initials || "U"}
                              </div>
                              <div>
                                <div className="font-semibold text-foreground">{emp.name}</div>
                                <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                                  <span>{emp.employeeId}</span>
                                  {emp.department && (
                                    <>
                                      <span>•</span>
                                      <span className="text-foreground/70">{emp.department}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          {emp.balances.map((b) => {
                            const pct = b.allocated > 0 ? Math.min(100, Math.round((b.used / b.allocated) * 100)) : 0;
                            const barColor =
                              pct >= 100 ? "bg-destructive" : pct >= 60 ? "bg-amber-500" : "bg-emerald-500";
                            return (
                              <td
                                key={b.leaveTypeId}
                                onClick={() => openLeaveHistory(emp, b)}
                                title="Click to view leave history"
                                className="px-4 py-3.5 text-center whitespace-nowrap cursor-pointer hover:bg-secondary/50 transition-colors"
                              >
                                <div className="inline-flex flex-col items-center w-24">
                                  <div className="flex items-baseline gap-1">
                                    <span className="font-bold text-foreground text-sm">{b.used}</span>
                                    <span className="text-[11px] text-muted-foreground">used</span>
                                  </div>
                                  <div className="w-full h-1.5 rounded-full bg-secondary overflow-hidden my-1.5">
                                    <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                                  </div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {b.remaining} / {b.allocated} left
                                  </div>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {historyModal && (
            <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-xl max-w-4xl w-full max-h-[85vh] overflow-hidden flex flex-col">
                <div className="flex items-center justify-between p-4 border-b border-border bg-secondary/20">
                  <div>
                    <h3 className="font-bold text-base text-foreground">
                      {historyModal.emp?.fullName || historyModal.emp?.name || "Employee"} — Leave History
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {historyModal.balance?.leaveTypeName || historyModal.balance?.code || "Leave"} • {historyModal.balance?.used ?? 0} used / {historyModal.balance?.allocated ?? 0} allocated
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistoryModal(null)}
                    className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="p-4 overflow-y-auto flex-1">
                  {historyModal.loading ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">Loading leave history...</div>
                  ) : historyModal.items.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">No leave history found for this leave type.</div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-border bg-secondary/30 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            <th className="px-3 py-2.5">S.No</th>
                            <th className="px-3 py-2.5">Request Create Date</th>
                            <th className="px-3 py-2.5">From Date</th>
                            <th className="px-3 py-2.5">To Date</th>
                            <th className="px-3 py-2.5">Days</th>
                            <th className="px-3 py-2.5">Reason</th>
                            <th className="px-3 py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {historyModal.items.map((lr, idx) => (
                            <tr key={lr.id || idx} className="hover:bg-secondary/20">
                              <td className="px-3 py-2.5 font-medium text-muted-foreground">{idx + 1}</td>
                              <td className="px-3 py-2.5 text-foreground whitespace-nowrap">
                                {lr.createdAt ? new Date(lr.createdAt).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.startDate ? new Date(lr.startDate).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.endDate ? new Date(lr.endDate).toLocaleDateString("en-IN") : lr.startDate ? new Date(lr.startDate).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.days ?? lr.totalDays ?? "—"} day(s)
                              </td>
                              <td className="px-3 py-2.5 text-muted-foreground max-w-[200px] break-words">
                                {lr.reason || lr.comment || "—"}
                              </td>
                              <td className="px-3 py-2.5">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    lr.status === "APPROVED"
                                      ? "bg-emerald-100 text-emerald-700"
                                      : lr.status === "REJECTED"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-amber-100 text-amber-700"
                                  }`}
                                >
                                  {lr.status || "PENDING"}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
                            <tr key={emp.id} className="hover:bg-secondary/25 transition-colors group">
                              <td className="px-4 py-3.5 whitespace-nowrap sticky left-0 bg-background group-hover:bg-secondary/25 z-10 border-r border-border/60">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-full bg-primary/10 text-primary font-semibold text-xs flex items-center justify-center shrink-0">
                                    {initials || "U"}
                                  </div>
                                  <div>
                                    <div className="font-semibold text-foreground">{emp.name}</div>
                                    <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                                      <span>{emp.employeeId}</span>
                                      {emp.department && (
                                        <>
                                          <span>•</span>
                                          <span className="text-foreground/70">{emp.department}</span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              {emp.balances.map((b) => {
                                const pct = b.allocated > 0 ? Math.min(100, Math.round((b.used / b.allocated) * 100)) : 0;
                                const barColor =
                                  pct >= 100 ? "bg-destructive" : pct >= 60 ? "bg-amber-500" : "bg-emerald-500";
                                if (showEmpLeavesModal) {
    const filteredEmployees = empLeavesData.employees.filter((emp) => {
      const q = empSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        (emp.employeeId || "").toLowerCase().includes(q) ||
        (emp.department || "").toLowerCase().includes(q)
      );
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowEmpLeavesModal(false)}
              className="rounded-lg border border-border p-2 text-muted-foreground hover:bg-secondary"
              aria-label="Back to Leave Policy"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Users className="h-6 w-6 text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="font-display text-2xl font-bold">All Employees Leave List</h1>
                {empLeavesData.year && (
                  <select
                    value={selectedLeaveYear}
                    onChange={(e) => {
                      const yr = Number(e.target.value);
                      setSelectedLeaveYear(yr);
                      openEmpLeavesModal(yr);
                    }}
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20 focus:outline-none cursor-pointer"
                  >
                    {(empLeavesData.availableYears?.length ? empLeavesData.availableYears : [empLeavesData.year]).map((yr) => (
                      <option key={yr} value={yr}>
                        AY {yr}-{String(yr + 1).slice(-2)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Overview of used and remaining leave balances across all active leave types.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-background border border-border card-shadow overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-secondary/20 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search by name, ID, or department..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {empLeavesData.leaveTypes.map((lt) => (
                <span
                  key={lt.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-background border border-border text-foreground"
                >
                  <span className="font-bold text-primary">{lt.code}</span>
                  <span className="text-muted-foreground">({lt.daysPerYear}d)</span>
                </span>
              ))}
              <span className="text-xs font-medium text-muted-foreground ml-1">
                {filteredEmployees.length} employees
              </span>
            </div>
          </div>

          <div className="p-6">
            {empLeavesLoading ? (
              <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <span className="text-sm font-medium">Loading employee leave balances...</span>
              </div>
            ) : empLeavesData.leaveTypes.length === 0 ? (
              <div className="text-center py-16 text-sm text-muted-foreground">
                No active leave types found. Create a leave type first.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-background">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-gradient-to-b from-secondary/80 to-secondary/40 border-b-2 border-border">
                    <tr className="divide-x divide-border/50">
                      <th className="px-5 py-3.5 text-left whitespace-nowrap">
                        <div className="text-xs font-bold uppercase tracking-wider text-foreground">Employee</div>
                        <div className="text-[11px] font-normal text-muted-foreground mt-0.5">Name, ID &amp; Department</div>
                      </th>
                      {empLeavesData.leaveTypes.map((lt) => (
                        <th key={lt.id} className="px-4 py-3.5 text-center whitespace-nowrap min-w-[140px]">
                          <div className="inline-flex items-center justify-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/20">
                            <span className="text-xs font-bold text-primary">{lt.code}</span>
                            <span className="text-[11px] font-medium text-primary/75">• {lt.daysPerYear}d</span>
                          </div>
                          <div className="text-[11px] font-medium text-muted-foreground mt-1 truncate max-w-[130px] mx-auto" title={lt.name}>
                            {lt.name}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredEmployees.map((emp) => {
                      const initials = emp.name
                        .split(" ")
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase();
                      return (
                        <tr key={emp.id} className="hover:bg-secondary/25 transition-colors">
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-primary/10 text-primary font-semibold text-xs flex items-center justify-center shrink-0">
                                {initials || "U"}
                              </div>
                              <div>
                                <div className="font-semibold text-foreground">{emp.name}</div>
                                <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                                  <span>{emp.employeeId}</span>
                                  {emp.department && (
                                    <>
                                      <span>•</span>
                                      <span className="text-foreground/70">{emp.department}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          {emp.balances.map((b) => {
                            const pct = b.allocated > 0 ? Math.min(100, Math.round((b.used / b.allocated) * 100)) : 0;
                            const barColor =
                              pct >= 100 ? "bg-destructive" : pct >= 60 ? "bg-amber-500" : "bg-emerald-500";
                            return (
                              <td
                                key={b.leaveTypeId}
                                onClick={() => openLeaveHistory(emp, b)}
                                title="Click to view leave history"
                                className="px-4 py-3.5 text-center whitespace-nowrap cursor-pointer hover:bg-secondary/50 transition-colors"
                              >
                                <div className="inline-flex flex-col items-center w-24">
                                  <div className="flex items-baseline gap-1">
                                    <span className="font-bold text-foreground text-sm">{b.used}</span>
                                    <span className="text-[11px] text-muted-foreground">used</span>
                                  </div>
                                  <div className="w-full h-1.5 rounded-full bg-secondary overflow-hidden my-1.5">
                                    <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                                  </div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {b.remaining} / {b.allocated} left
                                  </div>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {historyModal && (
            <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-xl max-w-4xl w-full max-h-[85vh] overflow-hidden flex flex-col">
                <div className="flex items-center justify-between p-4 border-b border-border bg-secondary/20">
                  <div>
                    <h3 className="font-bold text-base text-foreground">
                      {historyModal.emp?.fullName || historyModal.emp?.name || "Employee"} — Leave History
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {historyModal.balance?.leaveTypeName || historyModal.balance?.code || "Leave"} • {historyModal.balance?.used ?? 0} used / {historyModal.balance?.allocated ?? 0} allocated
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistoryModal(null)}
                    className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="p-4 overflow-y-auto flex-1">
                  {historyModal.loading ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">Loading leave history...</div>
                  ) : historyModal.items.length === 0 ? (
                    <div className="py-8 text-center text-xs text-muted-foreground">No leave history found for this leave type.</div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-border bg-secondary/30 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            <th className="px-3 py-2.5">S.No</th>
                            <th className="px-3 py-2.5">Request Create Date</th>
                            <th className="px-3 py-2.5">From Date</th>
                            <th className="px-3 py-2.5">To Date</th>
                            <th className="px-3 py-2.5">Days</th>
                            <th className="px-3 py-2.5">Reason</th>
                            <th className="px-3 py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {historyModal.items.map((lr, idx) => (
                            <tr key={lr.id || idx} className="hover:bg-secondary/20">
                              <td className="px-3 py-2.5 font-medium text-muted-foreground">{idx + 1}</td>
                              <td className="px-3 py-2.5 text-foreground whitespace-nowrap">
                                {lr.createdAt ? new Date(lr.createdAt).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.startDate ? new Date(lr.startDate).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.endDate ? new Date(lr.endDate).toLocaleDateString("en-IN") : lr.startDate ? new Date(lr.startDate).toLocaleDateString("en-IN") : "—"}
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                                {lr.days ?? lr.totalDays ?? "—"} day(s)
                              </td>
                              <td className="px-3 py-2.5 text-muted-foreground max-w-[200px] break-words">
                                {lr.reason || lr.comment || "—"}
                              </td>
                              <td className="px-3 py-2.5">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    lr.status === "APPROVED"
                                      ? "bg-emerald-100 text-emerald-700"
                                      : lr.status === "REJECTED"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-amber-100 text-amber-700"
                                  }`}
                                >
                                  {lr.status || "PENDING"}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
                                  <td
                                key={b.leaveTypeId}
                                onClick={() => openLeaveHistory(emp, b)}
                                title="Click to view leave history"
                                className="px-4 py-3.5 text-center whitespace-nowrap cursor-pointer hover:bg-secondary/50 transition-colors"
                              >
                                    <div className="inline-flex flex-col items-center w-24">
                                      <div className="flex items-baseline gap-1">
                                        <span className="font-bold text-foreground text-sm">{b.used}</span>
                                        <span className="text-[11px] text-muted-foreground">used</span>
                                      </div>
                                      <div className="w-full h-1.5 rounded-full bg-secondary overflow-hidden my-1.5">
                                        <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                                      </div>
                                      <div className="text-[11px] text-muted-foreground">
                                        {b.remaining} / {b.allocated} left
                                      </div>
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Team Previous Leave Modal */}
      {showTeamPrevLeaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-background shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <h3 className="font-display text-lg font-bold text-foreground">
                Fill Team Previous Leave
              </h3>
              <button
                type="button"
                onClick={() => setShowTeamPrevLeaveModal(false)}
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleTeamPrevLeaveSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Employee *
                </label>
                <select
                  required
                  value={teamPrevForm.employeeId}
                  onChange={(e) => setTeamPrevForm((p) => ({ ...p, employeeId: e.target.value }))}
                  className={inputClass}
                >
                  <option value="">Select employee...</option>
                  {teamEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.employeeId})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Leave Type *
                </label>
                <select
                  required
                  value={teamPrevForm.leaveTypeId}
                  onChange={(e) => setTeamPrevForm((p) => ({ ...p, leaveTypeId: e.target.value }))}
                  className={inputClass}
                >
                  <option value="">Select leave type...</option>
                  {leaveTypes.filter((lt) => lt.isActive).map((lt) => (
                    <option key={lt.id} value={lt.id}>
                      {lt.name} ({lt.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={teamPrevForm.startDate}
                    onChange={(e) =>
                      setTeamPrevForm((p) => ({
                        ...p,
                        startDate: e.target.value,
                        endDate: !p.endDate || e.target.value > p.endDate ? e.target.value : p.endDate,
                      }))
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">
                    End Date *
                  </label>
                  <input
                    type="date"
                    required
                    min={teamPrevForm.startDate || undefined}
                    value={teamPrevForm.endDate}
                    onChange={(e) => setTeamPrevForm((p) => ({ ...p, endDate: e.target.value }))}
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Reason
                </label>
                <textarea
                  rows={2}
                  value={teamPrevForm.reason}
                  onChange={(e) => setTeamPrevForm((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="Reason for previous leave..."
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTeamPrevLeaveModal(false)}
                  className="px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingTeamPrevLeave}
                  className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 disabled:opacity-50"
                >
                  {submittingTeamPrevLeave ? "Saving..." : "Submit Leave"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default LeavePolicy;
