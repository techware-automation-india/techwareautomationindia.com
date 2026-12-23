import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import {
  CalendarRange,
  Loader2,
  RefreshCw,
  Plus,
  Pencil,
  Trash2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  Users,
  Clock,
  MapPin,
  X,
  ArrowLeft,
  PartyPopper,
  Flag,
  Sparkles,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { apiGet, apiPost, apiPut, apiDelete } from "../../lib/api.js";
import { formatTimeRange } from "../../lib/timeFormat.js";

// ── constants ─────────────────────────────────────────────────────────────────
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// ── helpers ───────────────────────────────────────────────────────────────────
const fmtDate = (iso) => {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
};

const toDateStr = (d) => {
  const dt = new Date(d);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
};

// ── empty form ────────────────────────────────────────────────────────────────
const emptyForm = {
  employeeIds: [],
  fromDate: "",
  toDate: "",
  shiftId: "",
  locationId: "",
  note: "",
};

// ── StatCard ──────────────────────────────────────────────────────────────────
const StatCard = ({ icon: Icon, label, value, tone }) => {
  const tones = {
    primary: "bg-primary/10 text-primary",
    blue: "bg-blue-100 text-blue-700",
    green: "bg-green-100 text-green-700",
    amber: "bg-amber-100 text-amber-700",
  };
  return (
    <div className="rounded-2xl bg-background border border-border card-shadow p-5 flex items-center gap-4">
      <div
        className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${tones[tone]}`}
      >
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <div className="font-display text-2xl font-bold leading-none">
          {value}
        </div>
        <div className="text-xs text-muted-foreground mt-1">{label}</div>
      </div>
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-background shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <h3 className="font-display text-base font-bold text-foreground">
                Edit Roster — {editTarget.employee?.user?.fullName || "Employee"}
              </h3>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={editForm.date}
                  onChange={(e) => setEditForm((p) => ({ ...p, date: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Shift</label>
                <select
                  required
                  value={editForm.shiftId}
                  onChange={(e) => setEditForm((p) => ({ ...p, shiftId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                >
                  <option value="">-- Select Shift --</option>
                  {(shifts || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.startTime} - {s.endTime})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Location</label>
                <select
                  value={editForm.locationId}
                  onChange={(e) => setEditForm((p) => ({ ...p, locationId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                >
                  <option value="">-- None --</option>
                  {(locations || []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Note</label>
                <input
                  type="text"
                  value={editForm.note}
                  onChange={(e) => setEditForm((p) => ({ ...p, note: e.target.value }))}
                  placeholder="Optional note..."
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 disabled:opacity-60"
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ── input class ───────────────────────────────────────────────────────────────
const inputClass =
  "w-full px-4 py-2.5 rounded-lg border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition-shadow";

// ── Main component ────────────────────────────────────────────────────────────
const Roster = () => {
  const navigate = useNavigate();
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(
    today.getMonth() + 1,
  ).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() + 1);

  // data
  const [entries, setEntries] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [employeeDropdownOpen, setEmployeeDropdownOpen] = useState(false);
  const [dropdownSearch, setDropdownSearch] = useState("");

  // Sequential natural alphanumeric sorting by employeeCode or fullName
  const sortedEmployees = useMemo(() => {
    return [...employees].sort((a, b) => {
      const codeA = a.employeeProfile?.employeeCode || a.fullName || "";
      const codeB = b.employeeProfile?.employeeCode || b.fullName || "";
      return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: "base" });
    });
  }, [employees]);

  // Dropdown search filter
  const filteredDropdownEmployees = useMemo(() => {
    if (!dropdownSearch.trim()) return sortedEmployees;
    const q = dropdownSearch.toLowerCase().trim();
    return sortedEmployees.filter((emp) => {
      const name = (emp.fullName || "").toLowerCase();
      const code = (emp.employeeProfile?.employeeCode || "").toLowerCase();
      return name.includes(q) || code.includes(q);
    });
  }, [sortedEmployees, dropdownSearch]);

  // ui states
  const [loading, setLoading] = useState(true);
  const [metaLoaded, setMetaLoaded] = useState(false);
  const [view, setView] = useState("calendar"); // "calendar" | "table"
  const [filterEmp, setFilterEmp] = useState("");
  const [search, setSearch] = useState("");

  // form
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  // delete
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ shiftId: "", locationId: "", date: "", note: "" });
  const [savingEdit, setSavingEdit] = useState(false);

  const openEditModal = (entry) => {
    setEditTarget(entry);
    setEditForm({
      shiftId: entry.shiftId || entry.shift?.id || "",
      locationId: entry.locationId || entry.location?.id || "",
      date: entry.date ? new Date(entry.date).toISOString().slice(0, 10) : "",
      note: entry.note || "",
    });
  };

  const handleSaveEdit = async (ev) => {
    ev.preventDefault();
    if (!editTarget || savingEdit) return;
    setSavingEdit(true);
    try {
      await apiPut(`/roster/${editTarget.id}`, editForm);
      toast.success("Roster entry updated!");
      setEditTarget(null);
      loadAll();
    } catch (err) {
      toast.error(err?.message || "Failed to update roster entry.");
    } finally {
      setSavingEdit(false);
    }
  };
  const [deleting, setDeleting] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  // ── load roster entries & holidays ───────────────────────────────────────
  const loadRoster = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ year, month });
      if (filterEmp) params.set("employeeId", filterEmp);
      const [rosterRes, holidaysRes] = await Promise.all([
        apiGet(`/roster?${params}`),
        apiGet(`/holidays?year=${year}`).catch((err) => {
          console.warn("Failed to load holidays for roster calendar:", err);
          return { holidays: [] };
        }),
      ]);
      setEntries(rosterRes.entries ?? []);
      setHolidays(holidaysRes.holidays ?? []);
    } catch (err) {
      toast.error(err.message || "Failed to load roster.");
    } finally {
      setLoading(false);
    }
  }, [year, month, filterEmp]);

  // ── load meta (employees, shifts, locations) once ────────────────────────
  const loadMeta = useCallback(async () => {
    try {
      const d = await apiGet("/roster/meta");
      setEmployees(d.employees ?? []);
      setShifts(d.shifts ?? []);
      setLocations(d.locations ?? []);
      setMetaLoaded(true);
    } catch (err) {
      toast.error(err.message || "Failed to load dropdown data.");
    }
  }, []);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);
  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  // ── navigation ───────────────────────────────────────────────────────────
  const prevMonth = () => {
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
};
  const nextMonth = () => {
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else setMonth((m) => m + 1);
  };

  // ── save entry ───────────────────────────────────────────────────────────
  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.employeeIds?.length || !form.fromDate) {
      toast.error("Please select at least one employee and a from date.");
      return;
    }

    // If neither shiftId nor locationId is selected, the server will assign the default shift and default location
    const from = new Date(`${form.fromDate}T00:00:00`);
    const to = new Date(`${form.toDate || form.fromDate}T00:00:00`);

    if (to < from) {
      toast.error("To date must be after or equal to From date.");
      return;
    }

    setSaving(true);

    try {
      const entries = [];
      const currentDate = new Date(from);

      while (currentDate <= to) {
  // Use LOCAL date here because form dates are calendar dates,
  // not UTC timestamps.
  const dateStr = [
    currentDate.getFullYear(),
    String(currentDate.getMonth() + 1).padStart(2, "0"),
    String(currentDate.getDate()).padStart(2, "0"),
  ].join("-");

  for (const employeeId of form.employeeIds) {
    entries.push({
      employeeId,
      date: dateStr,
      shiftId: form.shiftId,
      locationId: form.locationId || "",
      note: form.note || "",
    });
  }

  currentDate.setDate(currentDate.getDate() + 1);
}

      await apiPost("/roster/bulk", { entries });

      const daysCount = Math.ceil((to - from) / (1000 * 60 * 60 * 24)) + 1;
      const employeeCount = form.employeeIds.length;
      const totalEntries = employeeCount * daysCount;

      toast.success(
        `${totalEntries} roster ${
          totalEntries === 1 ? "entry" : "entries"
        } created for ${employeeCount} employee${
          employeeCount === 1 ? "" : "s"
        }.`,
      );

      setForm(emptyForm);
      setEmployeeDropdownOpen(false);
      setShowForm(false);
      loadRoster();
    } catch (err) {
      toast.error(err.message || "Failed to save entries.");
    } finally {
      setSaving(false);
    }
  };

  // ── delete ───────────────────────────────────────────────────────────────
  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await apiDelete(`/roster/${deleteTarget.id}`);
      toast.success("Entry deleted.");
      setDeleteTarget(null);
      loadRoster();
    } catch (err) {
      toast.error(err.message || "Failed to delete entry.");
    } finally {
      setDeleting(false);
    }
  };

  // ── delete all visible roster entries ───────────────────────────────────
  const deleteAllRoster = async () => {
    if (deletingAll || deleting || entries.length === 0) return;

    const confirmed = window.confirm(
      `Delete ALL roster entries? This will permanently delete all roster data. This cannot be undone.`,
    );

    if (!confirmed) return;

    setDeletingAll(true);

    try {
      const result = await apiDelete("/roster/bulk-delete");

      toast.success(
        result.message || "All roster entries deleted successfully.",
      );

      setEntries([]);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || "Failed to delete all roster entries.");
      await loadRoster();
    } finally {
      setDeletingAll(false);
    }
  };

  // ── derived ──────────────────────────────────────────────────────────────
  const filteredEntries = entries.filter((e) => {
    const name = e.employee?.user?.fullName?.toLowerCase() ?? "";
    return name.includes(search.toLowerCase());
  });

  // calendar grid helpers
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDayOfWk = new Date(year, month - 1, 1).getDay();

  // group entries by "YYYY-MM-DD"
  const byDay = {};
  for (const e of filteredEntries) {
    const key = toDateStr(e.date);
    if (!byDay[key]) byDay[key] = [];
    byDay[key].push(e);
  }

  // group holidays by "YYYY-MM-DD"
  const byHoliday = useMemo(() => {
    const map = {};
    for (const h of holidays) {
      if (!h.date) continue;
      const key = toDateStr(h.date);
      if (!map[key]) map[key] = [];
      map[key].push(h);
    }
    return map;
  }, [holidays]);

  const uniqueEmployees = [
    ...new Map(
      entries.map((e) => [
        e.employeeId,
        e.employee?.user?.fullName ?? e.employeeId,
      ]),
    ).entries(),
  ];

  return (
    <div className="space-y-6 max-w-7xl">
      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => navigate(-1)} className="rounded-lg border border-border p-2 text-muted-foreground hover:bg-secondary" aria-label="Back">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
            <CalendarRange className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold">Roster</h1>
            <p className="text-sm text-muted-foreground">
              Plan and assign employee work schedules.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* View toggle */}
          <div className="flex rounded-lg border border-border overflow-hidden">
            {["calendar", "table"].map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors capitalize ${view === v ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground"}`}
              >
                {v}
              </button>
            ))}
          </div>
          <button
            onClick={loadRoster}
            disabled={loading}
            className="p-2 rounded-lg border border-border hover:bg-secondary transition-colors text-muted-foreground disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={deleteAllRoster}
            disabled={deletingAll || deleting || entries.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-destructive/30 text-destructive text-sm font-semibold hover:bg-destructive/10 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            title={
              entries.length
                ? `Delete all ${entries.length} loaded roster entries`
                : "No roster entries to delete"
            }
          >
            {deletingAll ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            {deletingAll ? "Deleting…" : "Delete All"}
          </button>

          <button
            onClick={() => setShowForm(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg cta-gradient text-white text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            <Plus className="h-4 w-4" /> Add Entry
          </button>
        </div>
      </div>

      {/* ── Stats ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatCard
          icon={CalendarRange}
          label="Total Entries"
          value={entries.length}
          tone="primary"
        />
        <StatCard
          icon={Users}
          label="Employees Rostered"
          value={new Set(entries.map((e) => e.employeeId)).size}
          tone="blue"
        />
        <StatCard
          icon={Clock}
          label="Shifts Used"
          value={new Set(entries.map((e) => e.shiftId)).size}
          tone="green"
        />
        <StatCard
          icon={MapPin}
          label="Locations Used"
          value={
            new Set(
              entries.filter((e) => e.locationId).map((e) => e.locationId),
            ).size
          }
          tone="amber"
        />
      </div>

      {/* ── Month navigator ── */}
      <div className="flex items-center justify-between rounded-2xl bg-background border border-border card-shadow px-5 py-3">
        <button
          onClick={prevMonth}
          className="p-1.5 rounded-lg hover:bg-secondary transition-colors text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="text-center">
          <div className="font-display text-lg font-bold">
            {MONTH_NAMES[month - 1]} {year}
          </div>
          <div className="text-xs text-muted-foreground">
            {entries.length} roster {entries.length === 1 ? "entry" : "entries"}
          </div>
        </div>
        <button
          onClick={nextMonth}
          className="p-1.5 rounded-lg hover:bg-secondary transition-colors text-muted-foreground hover:text-foreground"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      {/* ── Filters ── */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[220px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            className={`${inputClass} pl-9`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee…"
          />
        </div>

        <select
          className={`${inputClass} max-w-xs`}
          value={filterEmp}
          onChange={(e) => setFilterEmp(e.target.value)}
        >
          <option value="">All employees</option>
          {sortedEmployees.map((emp) => {
            const employeeId = emp.employeeProfile?.id ?? emp.id;
            return (
              <option key={employeeId} value={employeeId}>
                {emp.fullName}
                {emp.employeeProfile?.employeeCode
                  ? ` (${emp.employeeProfile.employeeCode})`
                  : ""}
              </option>
            );
          })}
        </select>
      </div>

      {/* ── Add Entry Form (Modal) ── */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Overlay - click to close */}
          <div
            className="absolute inset-0 bg-foreground/50"
            onClick={() => {
              setShowForm(false);
              setForm(emptyForm);
              setEmployeeDropdownOpen(false);
            }}
          />

          {/* Form Card */}
          <div className="relative bg-background rounded-2xl border border-border shadow-xl w-full max-w-4xl overflow-visible p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-semibold">
                Add Roster Entry
              </h2>
              <button
                onClick={() => {
                  setShowForm(false);
                  setForm(emptyForm);
                  setEmployeeDropdownOpen(false);
                }}
                className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={handleSave}
              className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              <div className="relative">
                {employeeDropdownOpen && (
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setEmployeeDropdownOpen(false)}
                  />
                )}
                <label className="text-sm font-medium mb-1.5 block">
                  Employees <span className="text-destructive">*</span>
                </label>

                {/* Dropdown button */}
                <button
                  type="button"
                  onClick={() => setEmployeeDropdownOpen((v) => !v)}
                  className={`${inputClass} flex items-center justify-between text-left`}
                >
                  <span className="truncate">
                    {form.employeeIds?.length > 0
                      ? `${form.employeeIds.length} employee${
                          form.employeeIds.length > 1 ? "s" : ""
                        } selected`
                      : "Select employees…"}
                  </span>

                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform ${
                      employeeDropdownOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {/* Checkbox dropdown */}
                {employeeDropdownOpen && (
                  <div className="absolute z-50 mt-1 w-full rounded-xl border border-border bg-background shadow-xl overflow-hidden">
                    {/* Search box */}
                    <div className="p-2 border-b border-border bg-secondary/30">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                        <input
                          type="text"
                          value={dropdownSearch}
                          onChange={(e) => setDropdownSearch(e.target.value)}
                          placeholder="Search employee name or code…"
                          className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-border bg-background text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
                          onClick={(e) => e.stopPropagation()}
                        />
                      </div>
                    </div>

                    {/* Select All */}
                    <label className="flex items-center gap-3 px-4 py-2.5 border-b border-border cursor-pointer hover:bg-secondary/50">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={
                          filteredDropdownEmployees.length > 0 &&
                          filteredDropdownEmployees.every((emp) => {
                            const empId = emp.employeeProfile?.id ?? emp.id;
                            return form.employeeIds?.includes(empId);
                          })
                        }
                        onChange={(e) => {
                          const visibleIds = filteredDropdownEmployees.map(
                            (emp) => emp.employeeProfile?.id ?? emp.id,
                          );
                          setForm((p) => {
                            const current = p.employeeIds || [];
                            if (e.target.checked) {
                              const combined = new Set([...current, ...visibleIds]);
                              return { ...p, employeeIds: Array.from(combined) };
                            } else {
                              return {
                                ...p,
                                employeeIds: current.filter(
                                  (id) => !visibleIds.includes(id),
                                ),
                              };
                            }
                          });
                        }}
                      />

                      <span className="text-sm font-semibold">Select All</span>
                    </label>

                    {/* Employee list */}
                    <div className="max-h-64 overflow-y-auto">
                      {filteredDropdownEmployees.length === 0 ? (
                        <div className="px-4 py-3 text-xs text-muted-foreground text-center">
                          No employees found matching "{dropdownSearch}".
                        </div>
                      ) : (
                        filteredDropdownEmployees.map((emp) => {
                          const employeeId = emp.employeeProfile?.id ?? emp.id;

                          const isSelected =
                            form.employeeIds?.includes(employeeId);

                          return (
                            <label
                              key={employeeId}
                              className="flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-secondary/40"
                            >
                              <input
                                type="checkbox"
                                className="h-4 w-4"
                                checked={isSelected}
                                onChange={(e) => {
                                  setForm((p) => {
                                    const current = p.employeeIds || [];

                                    return {
                                      ...p,
                                      employeeIds: e.target.checked
                                        ? [...current, employeeId]
                                        : current.filter(
                                            (id) => id !== employeeId,
                                          ),
                                    };
                                  });
                                }}
                              />

                              <div className="min-w-0">
                                <div className="text-sm font-medium truncate">
                                  {emp.fullName}
                                </div>

                                {emp.employeeProfile?.employeeCode && (
                                  <div className="text-xs text-muted-foreground">
                                    {emp.employeeProfile.employeeCode}
                                  </div>
                                )}
                              </div>
                            </label>
                          );
                        })
                      )}
                    </div>

                    {/* Selected count */}
                    <div className="border-t border-border px-4 py-2 text-xs text-muted-foreground flex items-center justify-between">
                      <span>
                        {form.employeeIds?.length || 0} employee
                        {(form.employeeIds?.length || 0) !== 1 ? "s" : ""}{" "}
                        selected
                      </span>
                      {form.employeeIds?.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setForm((p) => ({ ...p, employeeIds: [] }))}
                          className="text-xs font-medium text-rose-600 hover:underline"
                        >
                          Clear selected
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <div>
                <label className="text-sm font-medium mb-1.5 block">
                  From Date <span className="text-destructive">*</span>
                </label>
                <input
                  type="date"
                  className={inputClass}
                  value={form.fromDate}
                  min={todayStr}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      fromDate: e.target.value,
                      toDate:
                        p.toDate && e.target.value > p.toDate
                          ? e.target.value
                          : p.toDate,
                    }))
                  }
                  required
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-1.5 block">
                  To Date{" "}
                  <span className="text-muted-foreground font-normal">
                    (Optional)
                  </span>
                </label>
                <input
                  type="date"
                  className={inputClass}
                  value={form.toDate}
                  min={form.fromDate || todayStr}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, toDate: e.target.value }))
                  }
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-1.5 block">
                  Shift{" "}
                  <span className="text-muted-foreground font-normal text-xs">
                    (Optional — defaults if empty)
                  </span>
                </label>
                <select
                  className={inputClass}
                  value={form.shiftId}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, shiftId: e.target.value }))
                  }
                >
                  <option value="">Default Shift</option>
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatTimeRange(s.startTime, s.endTime, "–")})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1.5 block">
                  Location{" "}
                  <span className="text-muted-foreground font-normal text-xs">
                    (Optional — defaults if empty)
                  </span>
                </label>
                <select
                  className={inputClass}
                  value={form.locationId}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, locationId: e.target.value }))
                  }
                >
                  <option value="">Default Location</option>
                  {locations
                    .filter((l) => l.name.toLowerCase() !== "head office duty")
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                        {l.city ? ` — ${l.city}` : ""}
                      </option>
                    ))}
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="text-sm font-medium mb-1.5 block">Note</label>
                <input
                  className={inputClass}
                  value={form.note}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, note: e.target.value }))
                  }
                  placeholder="Optional note"
                  maxLength={300}
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setForm(emptyForm);
                    setEmployeeDropdownOpen(false);
                  }}
                  className="px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-secondary transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-lg cta-gradient text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  {saving ? "Saving…" : "Save Entry"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Loading ── */}
      {loading ? (
        <div className="rounded-2xl bg-background border border-border p-16 flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : view === "calendar" ? (
        /* ── Calendar View ── */
        <div className="rounded-2xl bg-background border border-border card-shadow overflow-hidden">
          {/* Day headers */}
          <div className="grid grid-cols-7 border-b border-border">
            {DAYS.map((d) => (
              <div
                key={d}
                className="py-2 text-center text-xs font-semibold text-muted-foreground bg-secondary/30"
              >
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {/* Leading empty cells */}
            {Array.from({ length: firstDayOfWk }).map((_, i) => (
              <div
                key={`e${i}`}
                className="min-h-[100px] border-r border-b border-border/40 bg-secondary/10"
              />
            ))}
            {/* Day cells */}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
              const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              const dayEntries = byDay[dateStr] ?? [];
              const dayHolidays = byHoliday[dateStr] ?? [];
              const isToday =
                year === today.getFullYear() &&
                month === today.getMonth() + 1 &&
                day === today.getDate();

              const hasNational = dayHolidays.some((h) => h.holidayType === "NATIONAL");
              const hasFestival = dayHolidays.some((h) => h.holidayType === "FESTIVAL");
              const hasHoliday = dayHolidays.length > 0;

              return (
                <div
                  key={day}
                  className={`min-h-[105px] border-r border-b border-border/40 p-1.5 flex flex-col gap-1 transition-colors ${
                    isToday
                      ? "bg-primary/5 ring-2 ring-inset ring-primary"
                      : hasNational
                      ? "bg-amber-500/[0.04] hover:bg-amber-500/[0.08]"
                      : hasFestival
                      ? "bg-purple-500/[0.04] hover:bg-purple-500/[0.08]"
                      : hasHoliday
                      ? "bg-rose-500/[0.03] hover:bg-rose-500/[0.06]"
                      : "hover:bg-secondary/10"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-bold ${
                        isToday
                          ? "text-primary"
                          : hasNational
                          ? "text-amber-600 dark:text-amber-400 font-extrabold"
                          : hasFestival
                          ? "text-purple-600 dark:text-purple-400 font-extrabold"
                          : "text-muted-foreground"
                      }`}
                    >
                      {day}
                    </span>

                    {/* Holiday Indicator Icon */}
                    {hasNational ? (
                      <span title="National Festival / Holiday" className="flex items-center">
                        <Flag className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                      </span>
                    ) : hasFestival ? (
                      <span title="Festival Holiday" className="flex items-center">
                        <PartyPopper className="h-3 w-3 text-purple-600 dark:text-purple-400" />
                      </span>
                    ) : hasHoliday ? (
                      <span title="Holiday" className="flex items-center">
                        <Sparkles className="h-3 w-3 text-rose-500 dark:text-rose-400" />
                      </span>
                    ) : null}
                  </div>

                  {/* Holiday / Festival Badges */}
                  {dayHolidays.map((h) => {
                    const isNat = h.holidayType === "NATIONAL";
                    const isFest = h.holidayType === "FESTIVAL";

                    return (
                      <div
                        key={h.id || h.name}
                        title={`${h.name} (${isNat ? "National Festival" : isFest ? "Festival" : "Holiday"})`}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold truncate flex items-center gap-1 border ${
                          isNat
                            ? "bg-amber-100/90 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800"
                            : isFest
                            ? "bg-purple-100/90 text-purple-900 border-purple-300 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800"
                            : "bg-rose-100/80 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900"
                        }`}
                      >
                        {isNat ? (
                          <Flag className="h-2.5 w-2.5 shrink-0 text-amber-700 dark:text-amber-300" />
                        ) : isFest ? (
                          <PartyPopper className="h-2.5 w-2.5 shrink-0 text-purple-700 dark:text-purple-300" />
                        ) : (
                          <Sparkles className="h-2.5 w-2.5 shrink-0 text-rose-600 dark:text-rose-400" />
                        )}
                        <span className="truncate">{h.name}</span>
                      </div>
                    );
                  })}
                  {dayEntries.map((e) => (
                    <div
                      key={e.id}
                      className="group relative rounded-md bg-primary/10 border border-primary/20 px-1.5 py-1 text-xs leading-tight"
                    >
                      <div className="font-semibold text-primary truncate">
                        {e.employee?.user?.fullName ?? "—"}
                      </div>
                      <div className="text-muted-foreground truncate">
                        {e.shift?.name}
                      </div>
                      {e.location && (
                        <div className="text-muted-foreground truncate">
                          {e.location.name}
                        </div>
                      )}
                      {/* delete btn on hover */}
                      <button
                        onClick={() => setDeleteTarget(e)}
                        className="absolute top-0.5 right-0.5 p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-destructive/20 text-destructive transition-all"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                  {/* quick-add: click empty day */}
                  <button
                    onClick={() => {
                      setForm((p) => ({
                        ...p,
                        fromDate: dateStr,
                        toDate: dateStr,
                      }));
                      setShowForm(true);
                    }}
                    className="mt-auto text-muted-foreground/40 hover:text-primary transition-colors self-center"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* ── Table View ── */
        <div className="rounded-2xl bg-background border border-border card-shadow overflow-hidden">
          {filteredEntries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <CalendarRange className="h-12 w-12 text-muted-foreground/30 mb-3" />
              <p className="text-sm text-muted-foreground">
                No roster entries for this month.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary/30 border-b border-border text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3 text-left">Employee</th>
                    <th className="px-5 py-3 text-left">Date</th>
                    <th className="px-5 py-3 text-left">Shift</th>
                    <th className="px-5 py-3 text-left">Timing</th>
                    <th className="px-5 py-3 text-left">Location</th>
                    <th className="px-5 py-3 text-left">Note</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredEntries.map((e) => (
                    <tr
                      key={e.id}
                      className="hover:bg-secondary/20 transition-colors"
                    >
                      <td className="px-5 py-3 font-semibold">
                        {e.employee?.user?.fullName ?? "—"}
                        {e.employee?.employeeCode && (
                          <span className="ml-1.5 text-xs text-primary/70 font-mono">
                            #{e.employee.employeeCode}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        {fmtDate(e.date)}
                      </td>
                      <td className="px-5 py-3">
                        <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-medium bg-primary/10 text-primary">
                          {e.shift?.name ?? "—"}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs whitespace-nowrap">
                        {e.shift
                          ? formatTimeRange(
                              e.shift?.startTime,
                              e.shift?.endTime,
                            )
                          : "—"}
                      </td>
                      <td className="px-5 py-3">{e.location?.name ?? "—"}</td>
                      <td className="px-5 py-3 text-muted-foreground max-w-[160px] truncate">
                        {e.note || "—"}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(e)}
                            className="p-2 rounded-lg hover:bg-primary/10 text-primary transition-colors cursor-pointer"
                            title="Edit"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(e)}
                            className="p-2 rounded-lg hover:bg-destructive/10 text-destructive transition-colors cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Delete confirm ── */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-foreground/50"
            onClick={() => !deleting && setDeleteTarget(null)}
          />
          <div className="relative bg-background rounded-2xl border border-border shadow-xl w-full max-w-md p-6">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-full bg-destructive/10 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <div className="flex-1">
                <h3 className="font-display text-lg font-bold">
                  Delete Roster Entry?
                </h3>
                <p className="text-sm text-muted-foreground mt-1">
                  Remove{" "}
                  <strong>{deleteTarget.employee?.user?.fullName}</strong>'s
                  entry for <strong>{fmtDate(deleteTarget.date)}</strong>? This
                  cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 mt-6">
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-secondary transition-colors disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-60"
              >
                {deleting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-background shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <h3 className="font-display text-base font-bold text-foreground">
                Edit Roster — {editTarget.employee?.user?.fullName || "Employee"}
              </h3>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={editForm.date}
                  onChange={(e) => setEditForm((p) => ({ ...p, date: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Shift</label>
                <select
                  required
                  value={editForm.shiftId}
                  onChange={(e) => setEditForm((p) => ({ ...p, shiftId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                >
                  <option value="">-- Select Shift --</option>
                  {(shifts || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.startTime} - {s.endTime})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Location</label>
                <select
                  value={editForm.locationId}
                  onChange={(e) => setEditForm((p) => ({ ...p, locationId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                >
                  <option value="">-- None --</option>
                  {(locations || []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Note</label>
                <input
                  type="text"
                  value={editForm.note}
                  onChange={(e) => setEditForm((p) => ({ ...p, note: e.target.value }))}
                  placeholder="Optional note..."
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 disabled:opacity-60"
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Roster;
