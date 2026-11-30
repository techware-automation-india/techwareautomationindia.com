import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ShoppingBag,
  Plus,
  Search,
  Trash2,
  X,
  IndianRupee,
  TrendingUp,
  PackageCheck,
  Clock,
  Folder,
  ChevronRight,
  Building2,
} from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost, apiDelete } from "../../lib/api.js";

const STORAGE_KEY = "techware_admin_sales_product_v2";

const MONTHS = [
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

const initialSales = [];

const SalesProduct = () => {
  const navigate = useNavigate();
  const [sales, setSales] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [companyFilter, setCompanyFilter] = useState("All");
  const [empFilter, setEmpFilter] = useState("All");
  const [selectedYear, setSelectedYear] = useState(null);
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    productName: "",
    customerName: "",
    quantity: 1,
    unitPrice: "",
    salesPerson: "",
    date: new Date().toISOString().slice(0, 10),
    status: "Lead",
  });

  useEffect(() => {
    try {
      localStorage.removeItem("techware_admin_sales_product_v1");
      localStorage.removeItem("techware_admin_sales_product_v2");
    } catch {}
    apiGet("/inventory/items")
      .then((d) => {
        const list = Array.isArray(d) ? d : d.items || [];
        setInventoryItems(list);
      })
      .catch(() => {});

    apiGet("/sales-products")
      .then((d) => {
        const dbItems = d?.salesProducts || [];
        if (dbItems.length > 0) {
          setSales((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            return [...dbItems.filter((x) => !existingIds.has(x.id)), ...prev];
          });
        }
      })
      .catch(() => {});

    apiGet("/requests")
      .then((d) => {
        const reqs = Array.isArray(d) ? d : d.requests || [];
        const salesReqs = reqs
          .filter((r) =>
            String(r.description || r.subject || "").toLowerCase().includes("sales product")
          )
          .map((r) => {
            const desc = String(r.description || "");
            const itemMatch = desc.match(/Item Name:\s*([^\n|]+)/i);
            const qtyMatch = desc.match(/Quantity:\s*(\d+)/i);
            const compMatch = desc.match(/(?:Company Name|Project Name):\s*([^\n|]+)/i);
            return {
              id: `REQ-${String(r.id).slice(0, 6).toUpperCase()}`,
              productName: itemMatch ? itemMatch[1].trim() : r.subject || "Sales Item",
              customerName:
                r.companyName ||
                r.projectName ||
                (compMatch ? compMatch[1].trim() : "") ||
                "Market Client",
              quantity: qtyMatch ? Number(qtyMatch[1]) : 1,
              unitPrice: 0,
              salesPerson:
                r.employee?.user?.fullName ||
                r.employee?.fullName ||
                r.employee?.name ||
                r.employeeName ||
                r.employee?.employeeId ||
                "Employee",
              approvedBy:
                r.reviewedBy?.fullName ||
                r.reviewedByName ||
                r.approvedBy ||
                (r.status === "APPROVED" || r.status === "COMPLETED" ? "System Admin" : "—"),
              date: (r.createdAt || new Date().toISOString()).slice(0, 10),
              status:
                r.status === "APPROVED" || r.status === "COMPLETED"
                  ? "Sold"
                  : r.status === "PENDING"
                  ? "Lead"
                  : "Quoted",
            };
          });
        if (salesReqs.length > 0) {
          setSales((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const merged = [...salesReqs.filter((s) => !existingIds.has(s.id)), ...prev];
            return merged;
          });
        }
      })
      .catch(() => {});
  }, []);

  const companies = useMemo(() => {
    const set = new Set(sales.map((s) => s.customerName).filter(Boolean));
    return ["All", ...Array.from(set)];
  }, [sales]);

  const salesEmployees = useMemo(() => {
    const set = new Set(sales.map((s) => s.salesPerson).filter(Boolean));
    return ["All", ...Array.from(set)];
  }, [sales]);

  const companyFilteredSales = useMemo(() => {
    return sales.filter((item) => {
      const matchesCompany = companyFilter === "All" || item.customerName === companyFilter;
      const matchesEmp = empFilter === "All" || item.salesPerson === empFilter;
      const matchesStatus = statusFilter === "All" || item.status === statusFilter;
      const matchesSearch =
        !search ||
        item.productName.toLowerCase().includes(search.toLowerCase()) ||
        item.customerName.toLowerCase().includes(search.toLowerCase()) ||
        (item.salesPerson || "").toLowerCase().includes(search.toLowerCase()) ||
        item.id.toLowerCase().includes(search.toLowerCase());
      return matchesCompany && matchesEmp && matchesStatus && matchesSearch;
    });
  }, [sales, companyFilter, empFilter, statusFilter, search]);

  const yearFolders = useMemo(() => {
    const map = {};
    for (const item of companyFilteredSales) {
      const yr = (item.date || "").slice(0, 4) || "Unknown";
      if (!map[yr]) map[yr] = { year: yr, count: 0, revenue: 0 };
      map[yr].count += 1;
      if (item.status === "Sold" || item.status === "Dispatched") {
        map[yr].revenue += Number(item.quantity || 0) * Number(item.unitPrice || 0);
      }
    }
    return Object.values(map).sort((a, b) => b.year.localeCompare(a.year));
  }, [companyFilteredSales]);

  const monthFolders = useMemo(() => {
    if (!selectedYear) return [];
    const map = {};
    for (const item of companyFilteredSales) {
      const yr = (item.date || "").slice(0, 4) || "Unknown";
      if (yr !== selectedYear) continue;
      const mIdx = Number((item.date || "").slice(5, 7)) - 1;
      const monthName = MONTHS[mIdx] || "Other";
      if (!map[monthName]) map[monthName] = { month: monthName, idx: mIdx, count: 0, revenue: 0 };
      map[monthName].count += 1;
      if (item.status === "Sold" || item.status === "Dispatched") {
        map[monthName].revenue += Number(item.quantity || 0) * Number(item.unitPrice || 0);
      }
    }
    return Object.values(map).sort((a, b) => b.idx - a.idx);
  }, [companyFilteredSales, selectedYear]);

  const visibleItems = useMemo(() => {
    if (!selectedYear || !selectedMonth) return [];
    return companyFilteredSales.filter((item) => {
      const yr = (item.date || "").slice(0, 4) || "Unknown";
      const mIdx = Number((item.date || "").slice(5, 7)) - 1;
      const monthName = MONTHS[mIdx] || "Other";
      return yr === selectedYear && monthName === selectedMonth;
    });
  }, [companyFilteredSales, selectedYear, selectedMonth]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!form.productName || !form.customerName || !form.unitPrice) {
      toast.error("Please fill in product, company/customer, and unit price.");
      return;
    }
    try {
      const res = await apiPost("/sales-products", {
        ...form,
        quantity: Number(form.quantity) || 1,
        unitPrice: Number(form.unitPrice) || 0,
        date: form.date || new Date().toISOString().slice(0, 10),
      });
      const newItem = res.salesProduct || {
        ...form,
        quantity: Number(form.quantity) || 1,
        unitPrice: Number(form.unitPrice) || 0,
        id: `SLS-${100 + sales.length + 1}`,
        date: form.date || new Date().toISOString().slice(0, 10),
      };
      setSales((prev) => [newItem, ...prev]);
      setForm({
        productName: "",
        customerName: "",
        quantity: 1,
        unitPrice: "",
        salesPerson: "",
        date: new Date().toISOString().slice(0, 10),
        status: "Lead",
      });
      setShowModal(false);
      toast.success("Product sale saved to database.");
    } catch (err) {
      toast.error(err.message || "Failed to save sales product.");
    }
  };

  const handleDelete = async (id) => {
    setSales((prev) => prev.filter((item) => item.id !== id));
    if (!String(id).startsWith("REQ-") && !String(id).startsWith("SLS-")) {
      apiDelete(`/sales-products/${id}`).catch(() => {});
    }
    toast.success("Sales entry removed.");
  };

  const totalRevenue = companyFilteredSales
    .filter((s) => s.status === "Sold" || s.status === "Dispatched")
    .reduce((sum, s) => sum + Number(s.quantity || 0) * Number(s.unitPrice || 0), 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => navigate("/admin/business-operations")}
            className="p-2.5 rounded-xl border border-border bg-background hover:bg-secondary text-muted-foreground hover:text-foreground transition-all shrink-0 cursor-pointer shadow-xs"
            aria-label="Back to Business Operations"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
              Sales Product (Marketing)
            </h1>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-all cursor-pointer shadow-xs shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Log Product Sale</span>
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl border border-border bg-card flex items-center gap-3.5">
          <div className="p-2.5 rounded-lg bg-blue-500/10 text-blue-600">
            <ShoppingBag className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Total Sales Entries</p>
            <p className="text-xl font-bold">{companyFilteredSales.length}</p>
          </div>
        </div>
        <div className="p-4 rounded-xl border border-border bg-card flex items-center gap-3.5">
          <div className="p-2.5 rounded-lg bg-amber-500/10 text-amber-600">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Open Leads / Quotes</p>
            <p className="text-xl font-bold">
              {companyFilteredSales.filter((s) => s.status === "Lead" || s.status === "Quoted").length}
            </p>
          </div>
        </div>
      </div>

      {/* Filters (Search, Company, Sales Employee, Status) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product, executive, ID..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>

        <div className="relative">
          <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <select
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-border bg-card text-sm"
          >
            {companies.map((comp) => (
              <option key={comp} value={comp}>
                {comp === "All" ? "All Companies" : comp}
              </option>
            ))}
          </select>
        </div>

        <select
          value={empFilter}
          onChange={(e) => setEmpFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-border bg-card text-sm"
        >
          {salesEmployees.map((emp) => (
            <option key={emp} value={emp}>
              {emp === "All" ? "All Sales Employees" : emp}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-border bg-card text-sm"
        >
          <option value="All">All Statuses</option>
          <option value="Lead">Lead</option>
          <option value="Quoted">Quoted</option>
          <option value="Sold">Sold</option>
          <option value="Dispatched">Dispatched</option>
        </select>
      </div>

      {/* Folder Breadcrumb */}
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <button
          type="button"
          onClick={() => {
            setSelectedYear(null);
            setSelectedMonth(null);
          }}
          className={`hover:text-primary cursor-pointer ${!selectedYear ? "text-primary font-semibold" : ""}`}
        >
          All Years
        </button>
        {selectedYear && (
          <>
            <ChevronRight className="h-3.5 w-3.5" />
            <button
              type="button"
              onClick={() => setSelectedMonth(null)}
              className={`hover:text-primary cursor-pointer ${!selectedMonth ? "text-primary font-semibold" : ""}`}
            >
              {selectedYear}
            </button>
          </>
        )}
        {selectedMonth && (
          <>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="text-primary font-semibold">{selectedMonth}</span>
          </>
        )}
      </div>

      {/* Level 1: Year Folders */}
      {!selectedYear && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {yearFolders.map((yf) => (
            <button
              key={yf.year}
              type="button"
              onClick={() => setSelectedYear(yf.year)}
              className="group p-5 rounded-2xl border border-border bg-card hover:border-primary/40 hover:shadow-sm transition-all text-left cursor-pointer space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600">
                  <Folder className="h-6 w-6" />
                </div>
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground">
                  {yf.count} items
                </span>
              </div>
              <div>
                <p className="font-bold text-lg group-hover:text-primary transition-colors">
                  {yf.year}
                </p>
              </div>
            </button>
          ))}
          {yearFolders.length === 0 && (
            <div className="col-span-full p-8 text-center rounded-xl border border-border bg-card text-muted-foreground text-sm">
              No sales records found.
            </div>
          )}
        </div>
      )}

      {/* Level 2: Month Folders */}
      {selectedYear && !selectedMonth && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {monthFolders.map((mf) => (
            <button
              key={mf.month}
              type="button"
              onClick={() => setSelectedMonth(mf.month)}
              className="group p-5 rounded-2xl border border-border bg-card hover:border-primary/40 hover:shadow-sm transition-all text-left cursor-pointer space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600">
                  <Folder className="h-6 w-6" />
                </div>
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground">
                  {mf.count} items
                </span>
              </div>
              <div>
                <p className="font-bold text-lg group-hover:text-primary transition-colors">
                  {mf.month}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Level 3: Sales Table for Selected Year & Month */}
      {selectedYear && selectedMonth && (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground border-b border-border">
              <tr>
                <th className="px-4 py-3">Sale ID</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Company / Client</th>
                <th className="px-4 py-3">Qty</th>
                <th className="px-4 py-3">Marketing By</th>
                <th className="px-4 py-3">Approved By</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleItems.map((item) => (
                <tr key={item.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{item.id}</td>
                  <td className="px-4 py-3 font-medium">{item.productName}</td>
                  <td className="px-4 py-3">{item.customerName}</td>
                  <td className="px-4 py-3 font-semibold">{item.quantity}</td>
                  <td className="px-4 py-3 text-muted-foreground">{item.salesPerson || "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{item.approvedBy || "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{item.date}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        item.status === "Sold" || item.status === "Dispatched"
                          ? "bg-emerald-500/10 text-emerald-600"
                          : item.status === "Quoted"
                          ? "bg-blue-500/10 text-blue-600"
                          : "bg-amber-500/10 text-amber-600"
                      }`}
                    >
                      {item.status === "Dispatched" && <PackageCheck className="h-3 w-3" />}
                      {item.status}
                    </span>
                  </td>
                </tr>
              ))}
              {visibleItems.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                    No sales entries in this folder.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-lg">Log Market Product Sale</h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAdd} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium mb-1">Product *</label>
                <input
                  list="sales-inventory-list"
                  value={form.productName}
                  onChange={(e) => setForm({ ...form, productName: e.target.value })}
                  placeholder="Select from inventory or type product"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                />
                <datalist id="sales-inventory-list">
                  {inventoryItems.map((i) => (
                    <option key={i.id} value={i.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Company / Market Client *</label>
                <input
                  value={form.customerName}
                  onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                  placeholder="e.g., Tata AutoComp Systems"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) || 1 })}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Unit Price (INR) *</label>
                  <input
                    type="number"
                    value={form.unitPrice}
                    onChange={(e) => setForm({ ...form, unitPrice: e.target.value })}
                    placeholder="4500"
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Sale Date</label>
                  <input
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Marketing Executive</label>
                  <input
                    value={form.salesPerson}
                    onChange={(e) => setForm({ ...form, salesPerson: e.target.value })}
                    placeholder="e.g., Amit Patil"
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                  >
                    <option>Lead</option>
                    <option>Quoted</option>
                    <option>Sold</option>
                    <option>Dispatched</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg border border-border text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
                >
                  Save Sale
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SalesProduct;
