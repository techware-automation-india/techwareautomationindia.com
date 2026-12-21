import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Folder, Loader2, PackageMinus, Search, RefreshCw, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { apiGet } from "../../lib/api.js";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const formatSpecs = (specs) => {
  if (!specs) return "—";
  let obj = specs;
  if (typeof specs === "string") {
    try {
      obj = JSON.parse(specs);
    } catch {
      return specs;
    }
  }
  if (Array.isArray(obj)) {
    const parts = obj
      .map((s) => `${s.key || s.name || ""}: ${s.value || ""}`.trim())
      .filter((s) => s && s !== ":");
    return parts.length ? parts.join(", ") : "—";
  }
  if (typeof obj === "object") {
    const parts = Object.entries(obj)
      .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
      .map(([k, v]) => `${k}: ${v}`);
    return parts.length ? parts.join(", ") : "—";
  }
  return "—";
};

const InventoryOutLogs = () => {
  const navigate = useNavigate();
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedYear, setSelectedYear] = useState(null);
  const [selectedMonth, setSelectedMonth] = useState(null);

  const loadIssues = async () => {
    setLoading(true);
    try {
      const res = await apiGet("/inventory/issues/all");
      const all = Array.isArray(res?.issues) ? res.issues : [];
      setIssues(all.filter((i) => !(i.notes || "").startsWith("Issued via Request")));
    } catch (err) {
      toast.error(err?.message || "Failed to load inventory out records.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIssues();
  }, []);

  const yearFolders = useMemo(() => {
    const map = new Map();
    issues.forEach((row) => {
      const d = new Date(row.issueDate || row.createdAt);
      if (Number.isNaN(d.getTime())) return;
      const y = d.getFullYear();
      map.set(y, (map.get(y) || 0) + 1);
    });
    return Array.from(map.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([year, count]) => ({ year, count }));
  }, [issues]);

  const monthFolders = useMemo(() => {
    if (selectedYear === null) return [];
    const map = new Map();
    issues.forEach((row) => {
      const d = new Date(row.issueDate || row.createdAt);
      if (Number.isNaN(d.getTime()) || d.getFullYear() !== selectedYear) return;
      const m = d.getMonth();
      map.set(m, (map.get(m) || 0) + 1);
    });
    return Array.from(map.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([monthIdx, count]) => ({
        monthIdx,
        name: MONTH_NAMES[monthIdx],
        count,
      }));
  }, [issues, selectedYear]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((i) => {
      const d = new Date(i.issueDate || i.createdAt);
      if (selectedYear !== null && d.getFullYear() !== selectedYear) return false;
      if (selectedMonth !== null && d.getMonth() !== selectedMonth) return false;
      if (!q) return true;
      return (
        (i.itemName || "").toLowerCase().includes(q) ||
        (i.inventoryItem?.code || i.inventoryItem?.sku || "").toLowerCase().includes(q) ||
        (i.assignedToPerson || "").toLowerCase().includes(q) ||
        (i.companyName || "").toLowerCase().includes(q) ||
        (i.notes || "").toLowerCase().includes(q)
      );
    });
  }, [issues, search, selectedYear, selectedMonth]);

  const handleBack = () => {
    if (selectedMonth !== null) {
      setSelectedMonth(null);
    } else if (selectedYear !== null) {
      setSelectedYear(null);
    } else {
      navigate("/admin/business-operations");
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto animate-in fade-in duration-300">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={handleBack}
            className="p-2.5 rounded-xl border border-border bg-background hover:bg-secondary text-muted-foreground hover:text-foreground transition-all shrink-0 cursor-pointer shadow-xs"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
              <PackageMinus className="h-6 w-6 text-rose-500" />
              Stock Issue & Return
            </h1>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedYear(null);
                  setSelectedMonth(null);
                }}
                className="hover:text-foreground font-medium"
              >
                Years
              </button>
              {selectedYear !== null && (
                <>
                  <ChevronRight className="h-3.5 w-3.5" />
                  <button
                    type="button"
                    onClick={() => setSelectedMonth(null)}
                    className="hover:text-foreground font-medium"
                  >
                    {selectedYear}
                  </button>
                </>
              )}
              {selectedMonth !== null && (
                <>
                  <ChevronRight className="h-3.5 w-3.5" />
                  <span className="text-foreground font-semibold">{MONTH_NAMES[selectedMonth]}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {selectedYear !== null && selectedMonth !== null && (
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item, person, company..."
                className="pl-9 pr-3 py-2 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 w-64"
              />
            </div>
          )}
          <button
            type="button"
            onClick={loadIssues}
            className="p-2 rounded-xl border border-border bg-background hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-border bg-background flex items-center justify-center py-16 text-sm text-muted-foreground gap-2">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Loading Stock Issue & Return records...
        </div>
      ) : selectedYear === null ? (
        yearFolders.length === 0 ? (
          <div className="rounded-2xl border border-border bg-background text-center py-16 text-sm text-muted-foreground">
            No Stock Issue & Return records found.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {yearFolders.map(({ year, count }) => (
              <button
                key={year}
                type="button"
                onClick={() => setSelectedYear(year)}
                className="group text-left rounded-2xl border border-border bg-background p-5 hover:border-primary/40 hover:shadow-md transition-all flex items-center justify-between"
              >
                <div className="flex items-center gap-3.5">
                  <div className="h-11 w-11 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600">
                    <Folder className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-display text-lg font-bold text-foreground">{year}</div>
                    <div className="text-xs text-muted-foreground">{count} record{count !== 1 ? "s" : ""}</div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
              </button>
            ))}
          </div>
        )
      ) : selectedMonth === null ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {monthFolders.map(({ monthIdx, name, count }) => (
            <button
              key={monthIdx}
              type="button"
              onClick={() => setSelectedMonth(monthIdx)}
              className="group text-left rounded-2xl border border-border bg-background p-5 hover:border-primary/40 hover:shadow-md transition-all flex items-center justify-between"
            >
              <div className="flex items-center gap-3.5">
                <div className="h-11 w-11 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600">
                  <Folder className="h-5 w-5" />
                </div>
                <div>
                  <div className="font-display text-base font-bold text-foreground">{name}</div>
                  <div className="text-xs text-muted-foreground">{count} record{count !== 1 ? "s" : ""}</div>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-background shadow-xs overflow-hidden">
          {filtered.length === 0 ? (
            <div className="text-center py-16 text-sm text-muted-foreground">
              No records found for {MONTH_NAMES[selectedMonth]} {selectedYear}.
            </div>
          ) : (
            <div className="overflow-y-auto max-h-[65vh]">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-secondary/95 backdrop-blur-xs text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold w-14 whitespace-nowrap">S.No</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Issue Date</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Item Name</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Item Code</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Tech Specs</th>
                    <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Qty</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Emp / Person Name</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Company / Project</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Status</th>
                    <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filtered.map((row, idx) => {
                    const isClosedIssue = (row.notes || "").includes("[ISSUE_CLOSED]");
                    const displayStatus = isClosedIssue ? "ISSUED" : row.status || "ISSUED";
                    const isReturned = displayStatus === "RETURNED";
                    const cleanNotes = (row.notes || "").replace(/\s*\[ISSUE_CLOSED\]/g, "").trim();
                    return (
                    <tr key={row.id || idx} className="even:bg-secondary/15 hover:bg-primary/5 transition-colors">
                      <td className="px-4 py-3 text-muted-foreground tabular-nums font-medium">{idx + 1}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-foreground">
                        {new Date(row.issueDate || row.createdAt).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          timeZone: "Asia/Kolkata",
                        })}
                      </td>
                      <td className="px-4 py-3 font-semibold text-foreground">{row.itemName}</td>
                      <td className="px-4 py-3 text-xs font-mono text-muted-foreground whitespace-nowrap">
                        {row.inventoryItem?.code || row.inventoryItem?.sku || "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground max-w-[220px]">
                        {(() => {
                          const text = formatSpecs(row.inventoryItem?.specifications);
                          if (!text || text === "—") return <span>—</span>;
                          return (
                            <div className="flex flex-wrap gap-1">
                              {text.split(", ").map((chip, cIdx) => (
                                <span
                                  key={cIdx}
                                  className="inline-flex items-center rounded-md bg-secondary/80 border border-border/70 px-1.5 py-0.5 text-[11px] font-medium text-foreground/85"
                                >
                                  {chip}
                                </span>
                              ))}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold ${
                            isReturned
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {isReturned ? `+${row.quantity}` : `-${row.quantity}`} {row.inventoryItem?.unit || "Nos"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-foreground whitespace-nowrap">{row.assignedToPerson || "—"}</td>
                      <td className="px-4 py-3 text-muted-foreground">{row.companyName || "—"}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            isReturned
                              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                              : "bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          {displayStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-normal break-words">
                        {cleanNotes || "—"}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default InventoryOutLogs;
