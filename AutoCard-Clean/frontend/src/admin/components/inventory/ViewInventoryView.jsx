import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useLocation } from "react-router-dom";
import { exportStyledExcelWithLogo } from "../../../lib/excelExportHelper.js";
import {
  Boxes,
  Search,
  RefreshCw,
  ArrowLeft,
  Filter,
  Package,
  History,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Tag,
  MapPin,
  IndianRupee,
  Layers,
  Image as ImageIcon,
  Eye,
  LayoutGrid,
  List,
  User,
  ShieldAlert,
  Clock,
  ExternalLink,
  Folder,
  Sparkles,
  ChevronRight,
  X,
  SlidersHorizontal,
  Compass,
  ArrowRight,
  Building,
  HelpCircle,
  Download,
  FileText
} from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost } from "../../../lib/api.js";
import ProductQuickViewModal, { resolveImageUrl } from "./ProductQuickViewModal.jsx";

// Resolves the Level-1 root category object { id, name, code, level: 1 } for an item
const getRootCategory = (item, categoriesList = []) => {
  if (!item) return null;
  const catId = item.categoryId || item.categoryRef?.id;

  // 1. Traverse up categoriesList
  if (catId && Array.isArray(categoriesList) && categoriesList.length > 0) {
    let curr = categoriesList.find((c) => c.id === catId);
    let depth = 0;
    while (curr && depth < 6) {
      if (Number(curr.level) === 1 || !curr.parentId) {
        return curr;
      }
      const parentId = curr.parentId;
      curr = categoriesList.find((c) => c.id === parentId);
      depth++;
    }
  }

  // 2. Fallback to item.categoryRef ancestry
  if (item.categoryRef) {
    let ref = item.categoryRef;
    if (Number(ref.level) === 1 || !ref.parentId) return ref;
    let curr = ref.parent;
    let depth = 0;
    while (curr && depth < 6) {
      if (Number(curr.level) === 1 || !curr.parentId) return curr;
      curr = curr.parent;
      depth++;
    }
    return ref;
  }

  return null;
};

// Safely extracts Technical Specifications as a readable/searchable string
const getSpecsText = (specifications) => {
  if (!specifications) return "";
  try {
    let raw = specifications;
    if (typeof raw === "string") raw = JSON.parse(raw);
    if (Array.isArray(raw)) {
      return raw
        .filter((s) => s && (s.key || s.value))
        .map((s) => `${s.key || ""}: ${s.value || ""}`.trim())
        .join(", ");
    }
    if (raw && typeof raw === "object") {
      return Object.entries(raw)
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ");
    }
  } catch {
    if (typeof specifications === "string") return specifications;
  }
  return "";
};

// Gets category hierarchy details: { rootName, subName, fullBreadcrumb, levels }
const getItemCategoryDetails = (item, categoriesList = []) => {
  if (!item) {
    return { rootName: "Uncategorized", subName: "", fullBreadcrumb: "Uncategorized", chain: [] };
  }

  const catId = item.categoryId || item.categoryRef?.id;
  const chain = [];

  if (catId && Array.isArray(categoriesList) && categoriesList.length > 0) {
    let curr = categoriesList.find((c) => c.id === catId);
    let depth = 0;
    while (curr && depth < 6) {
      chain.unshift({ id: curr.id, name: curr.name, level: curr.level });
      curr = curr.parentId ? categoriesList.find((c) => c.id === curr.parentId) : null;
      depth++;
    }
  } else if (item.categoryRef) {
    let curr = item.categoryRef;
    let depth = 0;
    while (curr && depth < 6) {
      chain.unshift({ id: curr.id, name: curr.name, level: curr.level });
      curr = curr.parent;
      depth++;
    }
  }

  if (chain.length === 0) {
    const raw = item.category || "Uncategorized";
    return { rootName: raw, subName: "", fullBreadcrumb: raw, chain: [] };
  }

  const names = chain.map((c) => c.name);
  const rootName = names[0] || "Uncategorized";
  const subName = names.length > 1 ? names.slice(1).join(" › ") : "";
  const fullBreadcrumb = names.join(" › ");

  return { rootName, subName, fullBreadcrumb, chain };
};

// Checks whether an item belongs to a target category ID (matches Level 1, subcategories, or uncategorized)
const isItemInCategoryId = (item, targetCategoryId, categoriesList = []) => {
  if (!item || !targetCategoryId || targetCategoryId === "ALL") return true;

  if (targetCategoryId === "UNCATEGORIZED") {
    return !item.categoryId && !item.categoryRef;
  }

  const catId = item.categoryId || item.categoryRef?.id;
  if (catId === targetCategoryId) return true;

  // Root category match (e.g. user selected Level 1, item is under child)
  const root = getRootCategory(item, categoriesList);
  if (root?.id === targetCategoryId) return true;

  // Walk up categoriesList
  if (catId && Array.isArray(categoriesList) && categoriesList.length > 0) {
    let curr = categoriesList.find((c) => c.id === catId);
    let depth = 0;
    while (curr && depth < 6) {
      if (curr.id === targetCategoryId) return true;
      curr = curr.parentId ? categoriesList.find((c) => c.id === curr.parentId) : null;
      depth++;
    }
  }

  // Walk up categoryRef
  if (item.categoryRef) {
    let curr = item.categoryRef;
    let depth = 0;
    while (curr && depth < 6) {
      if (curr.id === targetCategoryId) return true;
      curr = curr.parent;
      depth++;
    }
  }

  return false;
};

function SearchableSelect({ value, onChange, options, placeholder, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const selectedOption = options.find((opt) => String(opt.value) === String(value));
  const filtered = options.filter((opt) =>
    String(opt.label || "").toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) {
            setOpen((prev) => !prev);
            setQuery("");
          }
        }}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-secondary/40 border border-border/80 rounded-xl text-xs font-semibold text-left text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500/20 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
      >
        <span className="truncate">{selectedOption ? selectedOption.label : placeholder}</span>
        <span className="text-[10px] text-muted-foreground shrink-0">▼</span>
      </button>

      {open && !disabled && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border border-border bg-background shadow-xl overflow-hidden">
          <div className="p-2 border-b border-border/70 bg-secondary/20">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-border bg-background text-xs text-black dark:text-white placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-violet-500/30"
              />
            </div>
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-border/40">
            {filtered.length === 0 ? (
              <div className="px-3 py-3 text-center text-xs text-muted-foreground">No matches</div>
            ) : (
              filtered.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={`w-full text-left px-3 py-2 text-xs font-medium transition-colors hover:bg-violet-500/10 ${
                    String(opt.value) === String(value)
                      ? "bg-violet-500/15 font-bold text-violet-700 dark:text-violet-300"
                      : "text-black dark:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {historyModalItem &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
            <div className="w-full max-w-3xl rounded-2xl border border-border bg-background shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-border bg-gradient-to-r from-primary/5 via-background to-secondary/20">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="h-11 w-11 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                    <History className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-display text-lg font-bold text-foreground truncate">
                        {historyModalItem.name}
                      </h3>
                      {(historyModalItem.code || historyModalItem.sku) && (
                        <span className="inline-flex items-center rounded-md bg-secondary px-2 py-0.5 text-[11px] font-mono font-semibold text-muted-foreground border border-border">
                          SKU: {historyModalItem.code || historyModalItem.sku}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">Item Stock History</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1.5 text-right">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Current Stock
                    </div>
                    <div className="text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {historyModalItem.quantity ?? 0} {historyModalItem.unit || "Nos"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistoryModalItem(null)}
                    className="rounded-lg p-2 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
                    aria-label="Close"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="p-6 max-h-[65vh] overflow-y-auto">
                {historyLoading ? (
                  <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    Loading stock history...
                  </div>
                ) : historyRows.length === 0 ? (
                  <div className="text-center py-12 rounded-xl border border-dashed border-border bg-secondary/10 text-sm text-muted-foreground">
                    No stock history recorded yet for this item.
                  </div>
                ) : (
                  <div className="overflow-auto max-h-[340px] rounded-xl border border-border shadow-xs">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 z-10 bg-secondary/95 backdrop-blur-xs text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                        <tr>
                          <th className="px-4 py-3 text-left font-semibold w-14">S.No</th>
                          <th className="px-4 py-3 text-left font-semibold">Date (Item In Date)</th>
                          <th className="px-4 py-3 text-right font-semibold">Previous Stock</th>
                          <th className="px-4 py-3 text-right font-semibold">New Stock</th>
                          <th className="px-4 py-3 text-right font-semibold">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {historyRows.map((row, idx) => (
                          <tr
                            key={row.id || idx}
                            className="even:bg-secondary/15 hover:bg-primary/5 transition-colors"
                          >
                            <td className="px-4 py-3 text-muted-foreground tabular-nums font-medium">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-3 text-foreground whitespace-nowrap font-medium">
                              {new Date(row.createdAt).toLocaleString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                                timeZone: "Asia/Kolkata",
                              })}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                              {row.previousStock} {historyModalItem.unit || "Nos"}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums">
                              <span
                                className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${
                                  row.action === "IN"
                                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                    : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                                }`}
                              >
                                {row.action === "IN" ? `+${row.newStock}` : `-${row.newStock}`} {historyModalItem.unit || "Nos"}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums font-bold text-foreground">
                              {row.totalStock} {historyModalItem.unit || "Nos"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-end px-6 py-3 border-t border-border bg-secondary/10">
                <button
                  type="button"
                  onClick={() => setHistoryModalItem(null)}
                  className="px-4 py-1.5 rounded-lg border border-border bg-background text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

export default function ViewInventoryView({ onBackToHub }) {
  const [historyModalItem, setHistoryModalItem] = useState(null);
  const [historyRows, setHistoryRows] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const openHistoryModal = async (item) => {
    setHistoryModalItem(item);
    setHistoryRows([]);
    setHistoryLoading(true);
    try {
      const res = await apiGet(`/inventory/items/${item.id}/history`);
      setHistoryRows(Array.isArray(res?.history) ? res.history : []);
    } catch (err) {
      toast.error(err?.message || "Failed to load item history.");
    } finally {
      setHistoryLoading(false);
    }
  };
  const navigate = useNavigate();
  const location = useLocation();
  const orderBasePath = location.pathname.startsWith("/admin")
    ? "/admin/requests/tools-inventory"
    : "/employee/requests/tools-inventory";

  const [orderCart, setOrderCart] = useState([]);
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [orderNote, setOrderNote] = useState("");
  const [submittingOrder, setSubmittingOrder] = useState(false);

  const addToOrderCart = (item) => {
    setOrderCart((prev) => {
      const existing = prev.find((c) => c.item.id === item.id);
      if (existing) {
        return prev.map((c) =>
          c.item.id === item.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { item, quantity: 1 }];
    });
    toast.success(`Added "${item.name}" to order.`);
  };

  const updateOrderQty = (itemId, qty) => {
    const n = Math.max(1, Number(qty) || 1);
    setOrderCart((prev) =>
      prev.map((c) => (c.item.id === itemId ? { ...c, quantity: n } : c))
    );
  };

  const removeFromOrderCart = (itemId) => {
    setOrderCart((prev) => prev.filter((c) => c.item.id !== itemId));
  };

  const handleSubmitOrder = async () => {
    if (!orderCart.length || submittingOrder) return;
    setSubmittingOrder(true);
    try {
      const totalQty = orderCart.reduce((acc, c) => acc + Number(c.quantity || 1), 0);
      const itemLines = orderCart.map(
        (c, idx) =>
          `${idx + 1}. ${c.item.name} (${c.item.code || c.item.sku || "No SKU"}) — Qty: ${c.quantity} ${c.item.unit || "Nos"}`
      );
      const subject =
        orderCart.length === 1
          ? `Inventory Order: ${orderCart[0].item.name} (Qty: ${orderCart[0].quantity})`
          : `Inventory Order: ${orderCart.length} items (Total Qty: ${totalQty})`;
      const description = [
        "Ordered Items:",
        ...itemLines,
        orderNote.trim() ? `\nNote / Reason: ${orderNote.trim()}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      await apiPost("/requests", {
        type: "EQUIPMENT",
        companyName: "",
        subject,
        description,
      });

      toast.success(`Order for ${orderCart.length} item(s) submitted to Admin!`);
      setOrderCart([]);
      setOrderNote("");
      setShowOrderModal(false);
    } catch (err) {
      toast.error(err.message || "Failed to submit order.");
    } finally {
      setSubmittingOrder(false);
    }
  };
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters & Views
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState("table"); // "table" | "grid" (default table)
  const [viewingItem, setViewingItem] = useState(null);

  // Cascading Root Level Category & Item Filters (Level 1 -> Level 2 -> Level 3 -> Level 4 -> Item)
  const [level1Id, setLevel1Id] = useState("ALL");
  const [level2Id, setLevel2Id] = useState("ALL");
  const [level3Id, setLevel3Id] = useState("ALL");
  const [level4Id, setLevel4Id] = useState("ALL");
  const [selectedItemId, setSelectedItemId] = useState("ALL");

  const searchInputRef = useRef(null);

  const loadCatalogData = async () => {
    setLoading(true);
    try {
      const [itemsRes, catsRes] = await Promise.all([
        apiGet("/inventory/items"),
        apiGet("/inventory/categories"),
      ]);
      setItems(itemsRes.items || []);
      setCategories(catsRes.categories || []);
    } catch (err) {
      toast.error(err.message || "Failed to load master stock catalog.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalogData();
  }, []);

  // Level 1 Root Categories
  const level1Categories = useMemo(() => {
    return categories.filter((c) => Number(c.level) === 1 || !c.parentId);
  }, [categories]);

  // Level 2 Subcategories (children of chosen Level 1)
  const level2Options = useMemo(() => {
    if (level1Id === "ALL") return [];
    return categories.filter((c) => c.parentId === level1Id);
  }, [categories, level1Id]);

  // Level 3 Subcategories (children of chosen Level 2)
  const level3Options = useMemo(() => {
    if (level2Id === "ALL") return [];
    return categories.filter((c) => c.parentId === level2Id);
  }, [categories, level2Id]);

  // Level 4 Subcategories (children of chosen Level 3)
  const level4Options = useMemo(() => {
    if (level3Id === "ALL") return [];
    return categories.filter((c) => c.parentId === level3Id);
  }, [categories, level3Id]);

  // Cascade Handlers
  const handleLevel1Change = (val) => {
    setLevel1Id(val);
    setLevel2Id("ALL");
    setLevel3Id("ALL");
    setLevel4Id("ALL");
    setSelectedItemId("ALL");
  };

  const handleLevel2Change = (val) => {
    setLevel2Id(val);
    setLevel3Id("ALL");
    setLevel4Id("ALL");
    setSelectedItemId("ALL");
  };

  const handleLevel3Change = (val) => {
    setLevel3Id(val);
    setLevel4Id("ALL");
    setSelectedItemId("ALL");
  };

  const handleLevel4Change = (val) => {
    setLevel4Id(val);
    setSelectedItemId("ALL");
  };

  const handleResetHierarchy = () => {
    setLevel1Id("ALL");
    setLevel2Id("ALL");
    setLevel3Id("ALL");
    setLevel4Id("ALL");
    setSelectedItemId("ALL");
    setSearch("");
  };

  // Calculate accurate item counts for each Level 1 category (including all descendant items)
  const level1CategoryCounts = useMemo(() => {
    const counts = {};
    level1Categories.forEach((cat) => {
      counts[cat.id] = 0;
    });
    let uncategorizedCount = 0;

    items.forEach((item) => {
      const root = getRootCategory(item, categories);
      if (root && counts[root.id] !== undefined) {
        counts[root.id]++;
      } else if (root && root.id) {
        counts[root.id] = (counts[root.id] || 0) + 1;
      } else {
        uncategorizedCount++;
      }
    });

    return { counts, uncategorizedCount };
  }, [items, categories, level1Categories]);

  // Active category scope
  const activeEffectiveCategory = useMemo(() => {
    if (level4Id !== "ALL") return level4Id;
    if (level3Id !== "ALL") return level3Id;
    if (level2Id !== "ALL") return level2Id;
    if (level1Id !== "ALL") return level1Id;
    return "ALL";
  }, [level1Id, level2Id, level3Id, level4Id]);

  // Selected category object
  const activeCategoryObj = useMemo(() => {
    if (activeEffectiveCategory === "ALL") return null;
    return categories.find((c) => c.id === activeEffectiveCategory) || null;
  }, [activeEffectiveCategory, categories]);

  // Items in active category scope (for populating Item Dropdown)
  const categoryFilteredItems = useMemo(() => {
    if (activeEffectiveCategory === "ALL") return items;
    return items.filter((item) =>
      isItemInCategoryId(item, activeEffectiveCategory, categories)
    );
  }, [items, categories, activeEffectiveCategory]);

  // SEARCH TRIGGER FLAG:
  // "if user search then show if no search data is not show"
  // User search criteria is active if:
  // 1. Text search is typed (search.trim().length > 0) OR
  // 2. A Root Level Category is chosen (level1Id !== "ALL") OR
  // 3. A specific item is selected from dropdown (selectedItemId !== "ALL")
  const hasActiveSearch = useMemo(() => {
    return Boolean(
      search.trim().length > 0 ||
      level1Id !== "ALL" ||
      selectedItemId !== "ALL"
    );
  }, [search, level1Id, selectedItemId]);

  // Filter items based on user's active search and root hierarchy
  const filteredItems = useMemo(() => {
    if (!hasActiveSearch) {
      return []; // DATA IS NOT SHOWN UNLESS USER SEARCHES
    }

    const q = search.trim().toLowerCase();

    return items.filter((item) => {
      const { rootName, fullBreadcrumb } = getItemCategoryDetails(item, categories);

      const specsText = getSpecsText(item.specifications).toLowerCase();

      const matchesSearch =
        !q ||
        (item.name || "").toLowerCase().includes(q) ||
        (item.code || item.sku || "").toLowerCase().includes(q) ||
        (item.location || "").toLowerCase().includes(q) ||
        (item.warehouse || "").toLowerCase().includes(q) ||
        (item.createdByName || "").toLowerCase().includes(q) ||
        (item.description || "").toLowerCase().includes(q) ||
        specsText.includes(q) ||
        (item.categoryRef?.name || item.category || "").toLowerCase().includes(q) ||
        rootName.toLowerCase().includes(q) ||
        fullBreadcrumb.toLowerCase().includes(q);

      const matchesCategory =
        activeEffectiveCategory === "ALL" ||
        isItemInCategoryId(item, activeEffectiveCategory, categories);

      const matchesSelectedItem =
        selectedItemId === "ALL" || item.id === selectedItemId;

      return matchesSearch && matchesCategory && matchesSelectedItem;
    });
  }, [items, categories, search, hasActiveSearch, activeEffectiveCategory, selectedItemId]);

  // Metrics for all catalog
  const totalItemsCount = items.length;
  const totalStockQuantity = items.reduce((acc, curr) => acc + Number(curr.quantity || 0), 0);
  const totalValuation = items.reduce((acc, curr) => {
    const qty = Number(curr.quantity || 0);
    const cost = Number(curr.costPrice || 0);
    return acc + qty * cost;
  }, 0);
  const lowStockCount = items.filter(
    (i) => Number(i.quantity || 0) <= Number(i.minStock || 5) && Number(i.quantity || 0) > 0
  ).length;
  const outOfStockCount = items.filter((i) => Number(i.quantity || 0) === 0).length;

  // Search Results valuation & totals
  const searchResultsValuation = useMemo(() => {
    return filteredItems.reduce((acc, curr) => {
      return acc + Number(curr.quantity || 0) * Number(curr.costPrice || 0);
    }, 0);
  }, [filteredItems]);

  const searchResultsUnits = useMemo(() => {
    return filteredItems.reduce((acc, curr) => acc + Number(curr.quantity || 0), 0);
  }, [filteredItems]);

  // ─── Export to Excel (.xlsx) based on active Root Filters & Search ─────────
  const handleExportExcel = async () => {
    const exportData = filteredItems.length > 0 ? filteredItems : items;
    if (!exportData || exportData.length === 0) {
      toast.error("No items available to export.");
      return;
    }

    const escapeCsv = (val) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const headers = [
      "S.No",
      "Root 1",
      "Root 2",
      "Root 3",
      "Root 4",
      "Item Name",
      "SKU / Code",
      "Current Qty",
      "Min Stock",
      "Unit Price",
      "Valuation",
      "Location",
      "Status",
      "Technical Specification",
    ];

    // Group items by Root Level 1
    const groupedByRoot1 = new Map();
    exportData.forEach((item) => {
      const details = getItemCategoryDetails(item, categories);
      const chain = details.chain || [];
      const r1 = chain[0]?.name || details.rootName || "General";
      const r2 = chain[1]?.name || "—";
      const r3 = chain[2]?.name || "—";
      const r4 = chain[3]?.name || "—";

      if (!groupedByRoot1.has(r1)) {
        groupedByRoot1.set(r1, []);
      }
      groupedByRoot1.get(r1).push({ item, r1, r2, r3, r4 });
    });

    const colWidths = [8, 18, 18, 18, 18, 30, 16, 12, 12, 14, 16, 22, 14, 36];
    const rightAlignCols = [7, 8, 9, 10];
    const centerAlignCols = [0, 12];

    const filterScopeName = activeCategoryObj?.name
      ? `Root Scope: ${activeCategoryObj.name}`
      : level1Id !== "ALL"
      ? "Root Level 1 Filtered"
      : search.trim()
      ? `Search: "${search}"`
      : "Complete Stock Catalog";

    const totalUnits = exportData.reduce((acc, i) => acc + Number(i.quantity || 0), 0);
    const totalVal = exportData.reduce((acc, i) => acc + (Number(i.quantity || 0) * Number(i.costPrice || 0)), 0);

    const sheets = [];

    // Master Consolidated Sheet
    const masterRows = exportData.map((item, idx) => {
      const details = getItemCategoryDetails(item, categories);
      const chain = details.chain || [];
      const r1 = chain[0]?.name || details.rootName || "—";
      const r2 = chain[1]?.name || "—";
      const r3 = chain[2]?.name || "—";
      const r4 = chain[3]?.name || "—";
      const qty = Number(item.quantity || 0);
      const minS = Number(item.minStock || 5);
      const cost = Number(item.costPrice || 0);
      const valuation = qty * cost;
      const statusText = qty === 0 ? "Out of Stock" : qty <= minS ? "Low Stock" : "In Stock";

      return [
        idx + 1,
        r1,
        r2,
        r3,
        r4,
        item.name || "—",
        item.code || item.sku || "—",
        qty,
        minS,
        cost,
        valuation,
        item.warehouse || item.location || "—",
        statusText,
        getSpecsText(item.specifications) || item.description || "—",
      ];
    });

    const masterSubtotal = [
      "",
      "",
      "",
      "",
      "",
      "GRAND TOTAL UNITS / VALUATION:",
      "",
      totalUnits,
      "",
      "",
      Number(totalVal.toFixed(2)),
      "",
      "",
      "",
    ];

    sheets.push({
      name: "Master Catalog",
      title: "Master Stock Inventory Catalog",
      subtitle: `Scope: ${filterScopeName}  |  Total SKUs: ${exportData.length}  |  Units: ${totalUnits}  |  Valuation: Rs. ${totalVal.toLocaleString("en-IN")}`,
      headers,
      rows: masterRows,
      subtotalRow: masterSubtotal,
      colWidths,
      rightAlignCols,
      centerAlignCols,
    });

    // Individual Root Level 1 Tabs
    groupedByRoot1.forEach((entries, r1Name) => {
      let subtotalQty = 0;
      let subtotalVal = 0;

      const catRows = entries.map(({ item, r1, r2, r3, r4 }, idx) => {
        const qty = Number(item.quantity || 0);
        const minS = Number(item.minStock || 5);
        const cost = Number(item.costPrice || 0);
        const valuation = qty * cost;
        const statusText = qty === 0 ? "Out of Stock" : qty <= minS ? "Low Stock" : "In Stock";
        subtotalQty += qty;
        subtotalVal += valuation;

        return [
          idx + 1,
          r1,
          r2,
          r3,
          r4,
          item.name || "—",
          item.code || item.sku || "—",
          qty,
          minS,
          cost,
          valuation,
          item.warehouse || item.location || "—",
          statusText,
          getSpecsText(item.specifications) || item.description || "—",
        ];
      });

      const catSubtotal = [
        "",
        "",
        "",
        "",
        "",
        `SUBTOTAL (${r1Name}):`,
        "",
        subtotalQty,
        "",
        "",
        Number(subtotalVal.toFixed(2)),
        "",
        "",
        "",
      ];

      sheets.push({
        name: r1Name,
        title: `Category Stock Catalog: ${r1Name}`,
        subtitle: `Category: ${r1Name}  |  Active SKUs: ${entries.length}  |  Units: ${subtotalQty}  |  Valuation: Rs. ${subtotalVal.toLocaleString("en-IN")}`,
        headers,
        rows: catRows,
        subtotalRow: catSubtotal,
        colWidths,
        rightAlignCols,
        centerAlignCols,
      });
    });

    await exportStyledExcelWithLogo({
      filename: `Inventory_Stock_Catalog_${new Date().toISOString().slice(0, 10)}.xlsx`,
      sheets,
    });
    toast.success("Inventory Catalog exported to Excel with company logo & root tabs!");
  };

  // ─── Export to PDF (Printable Formatted View) ───────────────────────────────
  const handleExportPDF = () => {
    const exportData = filteredItems.length > 0 ? filteredItems : items;
    if (!exportData || exportData.length === 0) {
      toast.error("No items available to export.");
      return;
    }

    const printWin = window.open("", "_blank", "width=1200,height=850");
    if (!printWin) {
      toast.error("Popup blocked! Please allow popups to download or print PDF.");
      return;
    }

    const totalUnits = exportData.reduce((acc, i) => acc + Number(i.quantity || 0), 0);
    const totalValuation = exportData.reduce((acc, i) => acc + (Number(i.quantity || 0) * Number(i.costPrice || 0)), 0);

    const filterScopeName = activeCategoryObj?.name
      ? `Root Scope: ${activeCategoryObj.name}`
      : level1Id !== "ALL"
      ? "Root Level 1 Filtered"
      : search.trim()
      ? `Search: "${search}"`
      : "Complete Stock Catalog";

    // Group items by Root Level 1
    const groupedByRoot1 = new Map();
    exportData.forEach((item) => {
      const details = getItemCategoryDetails(item, categories);
      const chain = details.chain || [];
      const r1 = chain[0]?.name || details.rootName || "Unassigned";
      const r2 = chain[1]?.name || "—";
      const r3 = chain[2]?.name || "—";
      const r4 = chain[3]?.name || "—";

      if (!groupedByRoot1.has(r1)) {
        groupedByRoot1.set(r1, []);
      }
      groupedByRoot1.get(r1).push({ item, r1, r2, r3, r4 });
    });

    let globalItemIndex = 0;
    const rootSectionsHtml = Array.from(groupedByRoot1.entries())
      .map(([r1Name, groupItems], groupIdx) => {
        const groupUnits = groupItems.reduce((acc, { item }) => acc + Number(item.quantity || 0), 0);
        const groupVal = groupItems.reduce((acc, { item }) => acc + ((item.quantity || 0) * (item.costPrice || 0)), 0);

        const groupRowsHtml = groupItems
          .map(({ item, r1, r2, r3, r4 }) => {
            globalItemIndex += 1;
            const qty = Number(item.quantity || 0);
            const minS = Number(item.minStock || 5);
            const cost = Number(item.costPrice || 0);
            const val = qty * cost;
            const statusColor = qty === 0 ? "#e11d48" : qty <= minS ? "#d97706" : "#059669";
            const statusBg = qty === 0 ? "#ffe4e6" : qty <= minS ? "#fef3c7" : "#d1fae5";
            const statusText = qty === 0 ? "Out of Stock" : qty <= minS ? "Low Stock" : "In Stock";
            const specsSummary = getSpecsText(item.specifications) || item.description || "—";

            return `
              <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
                <td style="padding: 7px 6px; text-align: center; color: #64748b; font-weight: bold;">${globalItemIndex}</td>
                <td style="padding: 7px 8px; color: #1e3a8a; font-weight: 700;">${r1}</td>
                <td style="padding: 7px 8px; color: #4338ca;">${r2}</td>
                <td style="padding: 7px 8px; color: #b45309;">${r3}</td>
                <td style="padding: 7px 8px; color: #be123c;">${r4}</td>
                <td style="padding: 7px 8px; font-weight: bold; color: #0f172a;">
                  <div>${item.name || "—"}</div>
                  ${item.code || item.sku ? `<div style="font-size: 9px; font-family: monospace; color: #64748b;">${item.code || item.sku}</div>` : ""}
                </td>
                <td style="padding: 7px 8px; color: #334155; font-size: 13px; font-weight: 600; max-width: 220px;">${specsSummary}</td>
                <td style="padding: 7px 8px; text-align: center; font-weight: bold; color: ${qty === 0 ? '#e11d48' : '#0f172a'};">${qty} ${item.unit || "Nos"}</td>
                <td style="padding: 7px 8px; text-align: center; color: #64748b;">${minS}</td>
                <td style="padding: 7px 8px; text-align: right; color: #334155;">₹${cost.toLocaleString("en-IN")}</td>
                <td style="padding: 7px 8px; text-align: right; font-weight: bold; color: #047857;">₹${val.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td style="padding: 7px 8px; text-align: center;">
                  <span style="display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: bold; background: ${statusBg}; color: ${statusColor};">${statusText}</span>
                </td>
              </tr>
            `;
          })
          .join("");

        return `
          <div class="root-section ${groupIdx > 0 ? 'page-break' : ''}">
            <div class="root-category-banner">
              <div class="banner-left">
                <span class="root-badge">ROOT LEVEL 1</span>
                <span class="root-name">${r1Name}</span>
              </div>
              <div class="banner-right">
                <span>SKUs: <strong>${groupItems.length}</strong></span>
                <span>Units: <strong>${groupUnits}</strong></span>
                <span>Valuation: <strong>₹${groupVal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>
                <button class="no-print btn-print-cat" onclick="printCategorySection('${r1Name.replace(/'/g, "\\'")}')" title="Print/Download PDF for ${r1Name}">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: middle; margin-right: 4px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  Download ${r1Name} PDF
                </button>
              </div>
            </div>

            <table>
              <thead>
                <tr>
                  <th style="width: 35px; text-align: center;">S.No</th>
                  <th>Root 1</th>
                  <th>Root 2</th>
                  <th>Root 3</th>
                  <th>Root 4</th>
                  <th>Item Name</th>
                  <th>Technical Specification</th>
                  <th style="text-align: center;">Qty</th>
                  <th style="text-align: center;">Min Qty</th>
                  <th style="text-align: right;">Unit Price</th>
                  <th style="text-align: right;">Valuation</th>
                  <th style="text-align: center;">Status</th>
                </tr>
              </thead>
              <tbody>
                ${groupRowsHtml}
                <tr style="background: #f8fafc; font-weight: bold; border-top: 2px solid #cbd5e1; font-size: 11px;">
                  <td colspan="7" style="padding: 8px; text-align: right; color: #475569;">SUBTOTAL FOR ROOT 1 (${r1Name}):</td>
                  <td style="padding: 8px; text-align: center; color: #1e3a8a; font-weight: 800;">${groupUnits}</td>
                  <td colspan="2"></td>
                  <td style="padding: 8px; text-align: right; color: #047857; font-weight: 800;">₹${groupVal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td></td>
                </tr>
              </tbody>
            </table>
          </div>
        `;
      })
      .join("");

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Inventory Master Stock Catalog - Techware Automation</title>
          <meta charset="utf-8" />
          <style>
            @page { size: A4 landscape; margin: 10mm; }
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 16px; background: #fff; }
            tbody td { font-size: 13px !important; font-weight: 700 !important; }
            .no-print { margin-bottom: 14px; display: flex; gap: 10px; }
            .header-bar {
              display: flex;
              justify-content: space-between;
              align-items: center;
              border-bottom: 2px solid #7c3aed;
              padding-bottom: 14px;
              margin-bottom: 16px;
            }
            .company-brand-area {
              display: flex;
              align-items: center;
              gap: 16px;
            }
            .company-logo-img {
              height: 52px;
              width: auto;
              max-width: 160px;
              object-fit: contain;
            }
            .title { font-size: 20px; font-weight: 800; color: #5b21b6; margin: 0; }
            .subtitle { font-size: 11px; color: #64748b; margin: 2px 0 0 0; }
            .summary-box { display: flex; gap: 15px; margin-bottom: 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; }
            .summary-item { display: flex; flex-direction: column; }
            .summary-item span:first-child { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: bold; }
            .summary-item span:last-child { font-size: 13px; font-weight: 800; color: #0f172a; }
            .root-section { margin-bottom: 24px; }
            .root-category-banner {
              background: #f5f3ff;
              border-left: 4px solid #7c3aed;
              padding: 8px 12px;
              margin-bottom: 8px;
              display: flex;
              justify-content: space-between;
              align-items: center;
              border-radius: 0 6px 6px 0;
            }
            .banner-left { display: flex; align-items: center; gap: 8px; }
            .root-badge {
              font-size: 9px;
              font-weight: 800;
              background: #7c3aed;
              color: #fff;
              padding: 2px 6px;
              border-radius: 4px;
              letter-spacing: 0.05em;
            }
            .root-name { font-size: 14px; font-weight: 800; color: #4c1d95; }
            .banner-right {
              font-size: 11px;
              color: #475569;
              display: flex;
              align-items: center;
              gap: 16px;
            }
            .btn-print-cat {
              background: #7c3aed;
              color: #ffffff;
              border: none;
              border-radius: 4px;
              padding: 4px 10px;
              font-size: 10px;
              font-weight: 700;
              cursor: pointer;
              display: inline-flex;
              align-items: center;
              box-shadow: 0 1px 2px rgba(0,0,0,0.08);
              transition: background 0.15s;
            }
            .btn-print-cat:hover {
              background: #6d28d9;
            }
            table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 12px; }
            th { background: #f1f5f9; padding: 8px; border-top: 1px solid #cbd5e1; border-bottom: 2px solid #cbd5e1; font-weight: 700; text-transform: uppercase; font-size: 10px; color: #475569; text-align: left; }
            td { border-bottom: 1px solid #e2e8f0; vertical-align: middle; }
            @media print {
              .no-print { display: none; }
              body { padding: 0; }
              .page-break {
                page-break-before: always;
                break-before: page;
                margin-top: 20px;
              }
            }
          </style>
        </head>
        <body>
          <div class="no-print">
            <button onclick="window.print()" style="padding: 8px 16px; background: #7c3aed; color: #fff; border: none; border-radius: 6px; font-weight: bold; cursor: pointer;">Print / Save as PDF</button>
            <button onclick="window.close()" style="padding: 8px 16px; background: #e2e8f0; color: #0f172a; border: none; border-radius: 6px; font-weight: bold; cursor: pointer;">Close</button>
          </div>

          <div class="header-bar">
            <div class="company-brand-area">
              <img src="/techwareLogo.png" alt="Techware Automation" class="company-logo-img" onerror="this.src='/techwareLogo.svg'" />
              <div>
                <h1 class="title">Techware Automation — Master Inventory Catalog</h1>
                <p class="subtitle">Techware Automation (India) — Hierarchical Stock Report Classified by Root Level 1</p>
              </div>
            </div>
            <div style="text-align: right; font-size: 11px; color: #64748b;">
              <div>Scope: <strong>${filterScopeName}</strong></div>
              <div>Generated: <strong>${new Date().toLocaleString("en-IN")}</strong></div>
            </div>
          </div>

          <div class="summary-box">
            <div class="summary-item">
              <span>Root Level 1 Categories</span>
              <span>${groupedByRoot1.size} Groups</span>
            </div>
            <div class="summary-item">
              <span>Total Items Listed</span>
              <span>${exportData.length} SKUs</span>
            </div>
            <div class="summary-item">
              <span>Total Quantity</span>
              <span>${totalUnits} Units</span>
            </div>
            <div class="summary-item">
              <span>Total Valuation</span>
              <span style="color: #059669;">₹${totalValuation.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </div>

          ${rootSectionsHtml}

          <script>
            function printCategorySection(categoryName) {
              var sections = document.querySelectorAll('.root-section');
              sections.forEach(function(s) {
                var nameEl = s.querySelector('.root-name');
                if (nameEl && nameEl.innerText.trim() === categoryName.trim()) {
                  s.style.display = 'block';
                  s.classList.remove('page-break');
                } else {
                  s.style.display = 'none';
                }
              });
              window.print();
              setTimeout(function() {
                sections.forEach(function(s, idx) {
                  s.style.display = 'block';
                  if (idx > 0) s.classList.add('page-break');
                });
              }, 1000);
            }
          </script>
        </body>
      </html>
    `;

    printWin.document.open();
    printWin.document.write(htmlContent);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      try {
        printWin.print();
      } catch (e) {
        console.error("Print trigger error:", e);
      }
    }, 400);
  };

  return (
    <div className="space-y-6">
      {/* ═══════════════════════════════════════════════════════════════
          ULTRA PRO HEADER & BACK BAR
      ═══════════════════════════════════════════════════════════════ */}
      <div className="relative overflow-hidden rounded-3xl border border-border/80 bg-gradient-to-br from-card via-card/90 to-violet-500/5 p-6 sm:p-8 card-shadow">
        <div className="absolute top-0 right-0 -mt-10 -mr-10 h-60 w-60 rounded-full bg-violet-500/10 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 -mb-10 h-40 w-40 rounded-full bg-blue-500/10 blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-4">
            {onBackToHub && (
              <button
                type="button"
                onClick={onBackToHub}
                className="group p-3 rounded-2xl border border-border/80 bg-background/80 hover:bg-background text-muted-foreground hover:text-foreground transition-all duration-200 card-shadow hover:scale-105 active:scale-95 cursor-pointer shrink-0"
                title="Back to Inventory Submodules"
              >
                <ArrowLeft className="h-5 w-5 transition-transform group-hover:-translate-x-0.5" />
              </button>
            )}
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-violet-500/25 shrink-0">
              <Boxes className="h-7 w-7" />
            </div>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                View Inventory
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap self-end lg:self-center">
            {/* View Mode Toggle */}
            <div className="flex items-center bg-secondary/60 border border-border rounded-2xl p-1 shadow-inner">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                  viewMode === "table"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="Dense Master Table View"
              >
                <List className="h-4 w-4" />
                <span className="hidden sm:inline">Table</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                  viewMode === "grid"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="Grid View with Product Cards"
              >
                <LayoutGrid className="h-4 w-4" />
                <span className="hidden sm:inline">Grid</span>
              </button>
            </div>

            <button
              type="button"
              onClick={loadCatalogData}
              disabled={loading}
              className="p-3 rounded-2xl border border-border/80 bg-background text-muted-foreground hover:text-foreground hover:bg-secondary transition-all disabled:opacity-50 card-shadow hover:scale-105 active:scale-95 cursor-pointer"
              title="Refresh Master Catalog"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-primary" : ""}`} />
            </button>
          </div>
        </div>

      </div>



      {/* ═══════════════════════════════════════════════════════════════
          ULTRA PRO ROOT LEVEL MULTI-TIER FILTERING CONSOLE
      ═══════════════════════════════════════════════════════════════ */}
      <div className="rounded-3xl border border-border/90 bg-card p-6 card-shadow space-y-4">
        {/* Root Level Multi-Tier Dropdown Cascade */}
        <div>
          <div className="flex items-center justify-between gap-3 pb-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-violet-600" />
              <span className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                Root Level Hierarchy Filter
              </span>
              {activeEffectiveCategory !== "ALL" && (
                <span className="text-xs font-mono font-semibold text-violet-600 dark:text-violet-400 bg-violet-500/10 px-2.5 py-0.5 rounded-full border border-violet-500/20">
                  Scope: {activeCategoryObj?.name || activeEffectiveCategory}
                </span>
              )}
            </div>
          </div>

          {/* Text Search Bar (Category, Item Name, SKU Code, Technical Specification) */}
          <div className="relative">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Category, Item Name, SKU Code, or Technical Specification..."
              className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-violet-500/30"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            {/* 1. Root Level 1 */}
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-violet-600"></span>
                Root Level 1
              </label>
              <SearchableSelect
                value={level1Id}
                onChange={handleLevel1Change}
                placeholder="All Level 1"
                options={[
                  { value: "ALL", label: "All Level 1" },
                  ...level1Categories.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </div>

            {/* 2. Root Level 2 */}
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                Root Level 2
              </label>
              <SearchableSelect
                value={level2Id}
                onChange={handleLevel2Change}
                disabled={level1Id === "ALL" || level2Options.length === 0}
                placeholder={
                  level1Id === "ALL"
                    ? "Select Level 1 First"
                    : level2Options.length === 0
                    ? "No Subcategories"
                    : "All Level 2"
                }
                options={[
                  {
                    value: "ALL",
                    label:
                      level1Id === "ALL"
                        ? "Select Level 1 First"
                        : level2Options.length === 0
                        ? "No Subcategories"
                        : "All Level 2",
                  },
                  ...level2Options.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </div>

            {/* 3. Root Level 3 */}
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-600"></span>
                Root Level 3
              </label>
              <SearchableSelect
                value={level3Id}
                onChange={handleLevel3Change}
                disabled={level2Id === "ALL" || level3Options.length === 0}
                placeholder={
                  level2Id === "ALL"
                    ? "Select Level 2 First"
                    : level3Options.length === 0
                    ? "No Subcategories"
                    : "All Level 3"
                }
                options={[
                  {
                    value: "ALL",
                    label:
                      level2Id === "ALL"
                        ? "Select Level 2 First"
                        : level3Options.length === 0
                        ? "No Subcategories"
                        : "All Level 3",
                  },
                  ...level3Options.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </div>

            {/* 4. Root Level 4 */}
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-600"></span>
                Root Level 4
              </label>
              <SearchableSelect
                value={level4Id}
                onChange={handleLevel4Change}
                disabled={level3Id === "ALL" || level4Options.length === 0}
                placeholder={
                  level3Id === "ALL"
                    ? "Select Level 3 First"
                    : level4Options.length === 0
                    ? "No Subcategories"
                    : "All Level 4"
                }
                options={[
                  {
                    value: "ALL",
                    label:
                      level3Id === "ALL"
                        ? "Select Level 3 First"
                        : level4Options.length === 0
                        ? "No Subcategories"
                        : "All Level 4",
                  },
                  ...level4Options.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </div>

            {/* 5. Product / Item Select */}
            <div>
              <label className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                Product / Item
              </label>
              <SearchableSelect
                value={selectedItemId}
                onChange={setSelectedItemId}
                placeholder="All Items"
                options={[
                  { value: "ALL", label: "All Items" },
                  ...categoryFilteredItems.map((it) => ({
                    value: it.id,
                    label: `${it.name}${it.code || it.sku ? ` (${it.code || it.sku})` : ""}`,
                  })),
                ]}
              />
            </div>
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════
          SEARCH RESULTS OR "WAITING FOR SEARCH" STATE
      ═══════════════════════════════════════════════════════════════ */}
      {loading ? (
        <div className="p-20 text-center text-muted-foreground bg-card rounded-3xl border border-border card-shadow">
          <RefreshCw className="h-10 w-10 animate-spin mx-auto mb-4 text-violet-600" />
          <h3 className="text-base font-bold text-foreground">Loading Stock Catalog...</h3>
          <p className="text-xs text-muted-foreground mt-1">Fetching root hierarchy and product master data.</p>
        </div>
      ) : !hasActiveSearch ? (
        /* ─── EMPTY STATE: NO SEARCH PERFORMED YET (DATA NOT SHOWN) ─── */
        <div className="relative overflow-hidden rounded-3xl border border-dashed border-border/90 bg-gradient-to-b from-card to-card/60 p-12 sm:p-16 text-center card-shadow">
          <div className="max-w-lg mx-auto space-y-6">
            <div className="relative mx-auto w-24 h-24 rounded-3xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-600 dark:text-violet-400 shadow-inner">
              <Search className="h-10 w-10 animate-bounce" />
              <div className="absolute -bottom-2 -right-2 w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold shadow-md">
                <Folder className="h-4 w-4" />
              </div>
            </div>

            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-violet-500/10 text-violet-700 dark:text-violet-300 mb-3 border border-violet-500/20">
                <Compass className="h-3.5 w-3.5" />
                Root Level Search Mode
              </span>
              <h2 className="font-display text-2xl font-extrabold text-foreground tracking-tight">
                Select a Root Level to View Stock
              </h2>
              <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                Stock records are hidden by default. Select a <strong>Root Level 1</strong> category or product from the filters above to display inventory items.
              </p>
            </div>
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        /* ─── SEARCH RETURNED ZERO MATCHES ─── */
        <div className="rounded-3xl border border-border bg-card p-14 text-center card-shadow space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="h-8 w-8" />
          </div>
          <div>
            <h3 className="font-bold text-lg text-foreground">No Matching Stock Items</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto mt-1">
              No inventory records matched your search criteria in the selected category scope.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetHierarchy}
            className="px-4 py-2 bg-secondary text-foreground rounded-xl text-xs font-bold hover:bg-secondary/80 transition-colors cursor-pointer"
          >
            Clear Search Filters
          </button>
        </div>
      ) : (
        /* ─── DATA RESULTS FOUND: RENDER ULTRA PRO CARDS OR TABLE ─── */
        <div className="space-y-4">
          {viewMode === "grid" ? (
            /* ═══════════════════════════════════════════════════════════════
                ULTRA PRO GRID VIEW
            ═══════════════════════════════════════════════════════════════ */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredItems.map((item) => {
                const qty = Number(item.quantity || 0);
                const minS = Number(item.minStock || 5);
                const cost = Number(item.costPrice || 0);
                const totalVal = qty * cost;
                const isLowStock = qty > 0 && qty <= minS;
                const isOutOfStock = qty === 0;
                const { rootName, subName, fullBreadcrumb } = getItemCategoryDetails(item, categories);
                const photoSrc = resolveImageUrl(item.photoUrl || item.img);

                const specsArr = Array.isArray(item.specifications)
                  ? item.specifications
                  : item.specifications && typeof item.specifications === "object"
                  ? Object.entries(item.specifications).map(([k, v]) => ({ key: k, value: v }))
                  : [];

                return (
                  <div
                    key={item.id}
                    className="group rounded-3xl border border-border/90 bg-card p-3.5 text-black dark:text-white card-shadow hover:border-violet-500/50 hover:shadow-xl transition-all duration-300 flex flex-col justify-between space-y-2"
                  >
                    <div>
                      {/* Product Photo Canvas */}
                      <div
                        onClick={() => setViewingItem(item)}
                        className="relative w-full h-40 rounded-2xl bg-secondary/30 border border-border/70 overflow-hidden flex items-center justify-center mb-2 group/img cursor-pointer transition-colors hover:bg-secondary/50"
                      >
                        {photoSrc ? (
                          <img
                            src={photoSrc}
                            alt={item.name}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-fill transition-transform duration-300 group-hover/img:scale-105"
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                              if (e.currentTarget.nextSibling) {
                                e.currentTarget.nextSibling.style.display = "flex";
                              }
                            }}
                          />
                        ) : null}

                        {/* Fallback Placeholder */}
                        <div
                          className={`flex flex-col items-center justify-center text-muted-foreground/50 p-4 text-center ${
                            photoSrc ? "hidden" : "flex"
                          }`}
                        >
                          <Package className="h-12 w-12 stroke-[1.2] mb-1 text-muted-foreground/40" />
                          <span className="text-[10px] font-mono uppercase tracking-wider">
                            No Photo Preview
                          </span>
                        </div>

                        {/* Hover Overlay Button */}
                        <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center gap-2">
                          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-gray-950 text-xs font-extrabold shadow-xl">
                            <Eye className="h-4 w-4 text-violet-600" />
                            <span>Inspect Product</span>
                          </span>
                        </div>
                      </div>

                      {/* Title & SKU */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h3
                              onClick={() => setViewingItem(item)}
                              className="font-extrabold text-lg text-black dark:text-white line-clamp-1 hover:text-violet-600 transition-colors cursor-pointer"
                              title={item.name}
                            >
                              {item.name}
                            </h3>
                            <button
                              type="button"
                              onClick={() => openHistoryModal(item)}
                              className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-border bg-secondary/50 px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/10 transition-colors"
                            >
                              <History className="h-3 w-3" />
                              History
                            </button>
                          </div>
                          <div className={`grid gap-2 pt-1 ${item.companyName ? "grid-cols-2" : "grid-cols-1"}`}>
                            <div className="rounded-xl border border-violet-500/20 bg-violet-500/5 px-2.5 py-1.5">
                              <span className="block text-[9px] font-bold uppercase tracking-wider text-violet-600 dark:text-violet-400">
                                SKU / Item Code
                              </span>
                              <span className="flex items-center gap-1 text-xs font-mono font-bold text-black dark:text-white truncate">
                                <Tag className="h-3 w-3 text-violet-500 shrink-0" />
                                {item.code || item.sku || "NO-CODE"}
                              </span>
                            </div>
                            {item.companyName && (
                              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5">
                                <span className="block text-[9px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                                  Company
                                </span>
                                <span className="block text-xs font-bold text-black dark:text-white truncate" title={item.companyName}>
                                  {item.companyName}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setViewingItem(item)}
                          className="p-2 rounded-xl border border-border bg-secondary/40 hover:bg-secondary text-muted-foreground hover:text-violet-600 transition-colors cursor-pointer shrink-0 shadow-xs"
                          title="View Details"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => addToOrderCart(item)}
                          className="px-2.5 py-2 rounded-xl bg-primary text-white hover:opacity-90 transition-opacity cursor-pointer shrink-0 text-xs font-semibold shadow-xs"
                          title="Add to Order"
                        >
                          {orderCart.find((c) => c.item.id === item.id)
                            ? `In Order (${orderCart.find((c) => c.item.id === item.id).quantity})`
                            : "+ Add to Order"}
                        </button>
                      </div>

                      {/* Breadcrumb Hierarchy Path */}
                      <div className="mt-2.5 text-[11px] text-muted-foreground flex items-center gap-1 flex-wrap bg-secondary/20 p-2 rounded-xl border border-border/60">
                        <Layers className="h-3.5 w-3.5 text-violet-600 shrink-0" />
                        <span className="font-semibold text-foreground/90 truncate max-w-full">
                          {fullBreadcrumb}
                        </span>
                      </div>

                      {/* Specifications Preview */}
                      {specsArr.length > 0 && (
                        <div className="mt-3 p-2.5 rounded-xl bg-secondary/30 border border-border/60 text-xs space-y-1 max-h-24 overflow-y-auto scrollbar-none">
                          <div className="flex flex-wrap gap-1.5">
                            {specsArr.slice(0, 4).map((sp, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded-md bg-background border border-border text-muted-foreground font-mono text-[10px]"
                              >
                                <strong className="text-foreground">{sp.key}:</strong> {String(sp.value || "—")}
                              </span>
                            ))}
                            {specsArr.length > 4 && (
                              <span className="px-1.5 py-0.5 text-[10px] text-violet-600 font-bold">
                                +{specsArr.length - 4} more
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Bottom Pricing & Valuation Bar */}
                    <div className="pt-3 border-t border-border flex items-center justify-between text-xs flex-wrap gap-2">
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                          Stock Level
                        </span>
                        <span className="font-extrabold text-foreground text-sm">
                          {qty} {item.unit || "Nos"}
                        </span>
                      </div>

                      <div className="text-center">
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                          Cost / Unit
                        </span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400 text-xs">
                          ₹{cost.toLocaleString("en-IN")}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">
                          Total Value
                        </span>
                        <span className="font-extrabold text-foreground text-sm">
                          ₹{totalVal.toLocaleString("en-IN")}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* ═══════════════════════════════════════════════════════════════
                ULTRA PRO TABLE VIEW
            ═══════════════════════════════════════════════════════════════ */
            <div className="rounded-3xl border border-border overflow-hidden bg-card card-shadow">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-secondary/50 text-muted-foreground uppercase tracking-wider font-bold">
                      <th className="py-4 px-4 w-16">Preview</th>
                      <th className="py-4 px-4">Product Name & Code</th>
                      <th className="py-4 px-4">Root & Hierarchy</th>
                      <th className="py-4 px-4">Stock Qty</th>
                      <th className="py-4 px-4">Unit Price</th>
                      <th className="py-4 px-4">Total Value</th>
                      <th className="py-4 px-4">Created By</th>
                      <th className="py-4 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredItems.map((item) => {
                      const qty = Number(item.quantity || 0);
                      const minS = Number(item.minStock || 5);
                      const cost = Number(item.costPrice || 0);
                      const totalVal = qty * cost;
                      const isLowStock = qty > 0 && qty <= minS;
                      const isOutOfStock = qty === 0;
                      const { rootName, subName } = getItemCategoryDetails(item, categories);
                      const photoSrc = resolveImageUrl(item.photoUrl || item.img);

                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-secondary/30 transition-colors cursor-pointer"
                          onClick={() => setViewingItem(item)}
                        >
                          {/* Image */}
                          <td className="py-3 px-4">
                            <div className="w-16 h-16 rounded-xl bg-secondary/60 border border-border overflow-hidden flex items-center justify-center shrink-0">
                              {photoSrc ? (
                                <img
                                  src={photoSrc}
                                  alt={item.name}
                                  loading="lazy"
                                  decoding="async"
                                  className="w-full h-full object-contain p-1"
                                  onError={(e) => {
                                    e.currentTarget.style.display = "none";
                                    if (e.currentTarget.nextSibling) {
                                      e.currentTarget.nextSibling.style.display = "flex";
                                    }
                                  }}
                                />
                              ) : null}
                              <div
                                className={`flex flex-col items-center justify-center text-muted-foreground/50 ${
                                  photoSrc ? "hidden" : "flex"
                                }`}
                              >
                                <Package className="h-5 w-5" />
                              </div>
                            </div>
                          </td>

                          {/* Name & Code */}
                          <td className="py-3 px-4">
                            <div className="font-extrabold text-foreground text-sm hover:text-violet-600 transition-colors">
                              {item.name}
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground mt-0.5">
                              {item.code || item.sku || "—"}
                            </div>
                          </td>

                          {/* Hierarchy */}
                          <td className="py-3 px-4">
                            <div className="flex flex-col gap-0.5">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-violet-500/10 text-violet-700 dark:text-violet-300 font-bold text-[11px] border border-violet-500/20 w-fit">
                                <Folder className="h-3 w-3" />
                                {rootName}
                              </span>
                              {subName && (
                                <span className="text-[10px] text-muted-foreground font-medium pl-1 truncate max-w-[180px]">
                                  › {subName}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Stock Qty */}
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold border ${
                                isOutOfStock
                                  ? "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30"
                                  : isLowStock
                                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30"
                                  : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                              }`}
                            >
                              {qty} {item.unit || "Nos"}
                            </span>
                          </td>

                          {/* Unit Price */}
                          <td className="py-3 px-4 font-bold text-xs text-emerald-600 dark:text-emerald-400">
                            ₹{cost.toLocaleString("en-IN")}
                          </td>

                          {/* Total Valuation */}
                          <td className="py-3 px-4 font-extrabold text-xs text-foreground">
                            ₹{totalVal.toLocaleString("en-IN")}
                          </td>

                          {/* Created By */}
                          <td className="py-3 px-4">
                            <span className="inline-flex items-center gap-1 font-semibold text-violet-700 dark:text-violet-300 bg-violet-500/10 px-2 py-0.5 rounded-full border border-violet-500/20 text-[10px]">
                              <User className="h-3 w-3" />
                              {item.createdByName || "Admin"}
                            </span>
                          </td>

                          {/* Action */}
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setViewingItem(item);
                              }}
                              className="p-2 rounded-xl hover:bg-secondary text-muted-foreground hover:text-violet-600 transition-colors cursor-pointer"
                              title="Inspect Product"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                addToOrderCart(item);
                              }}
                              className="ml-1.5 px-2.5 py-1.5 rounded-xl bg-primary text-white hover:opacity-90 transition-opacity cursor-pointer text-xs font-semibold"
                              title="Add to Order"
                            >
                              {orderCart.find((c) => c.item.id === item.id)
                                ? `In Order (${orderCart.find((c) => c.item.id === item.id).quantity})`
                                : "+ Add to Order"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════
          QUICK VIEW MODAL / LIGHTBOX
      ═══════════════════════════════════════════════════════════════ */}
      <ProductQuickViewModal
        isOpen={!!viewingItem}
        onClose={() => setViewingItem(null)}
        item={viewingItem}
      />

      {/* Floating Multi-Item Order Cart Bar */}
      {orderCart.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-2xl rounded-2xl border border-primary/30 bg-background/95 backdrop-blur-md shadow-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary text-white text-xs font-bold">
              {orderCart.length}
            </span>
            <div className="text-sm font-semibold text-foreground">
              {orderCart.length} item(s) selected • Total Qty:{" "}
              {orderCart.reduce((acc, c) => acc + Number(c.quantity || 1), 0)}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOrderCart([])}
              className="px-3 py-1.5 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:bg-secondary"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setShowOrderModal(true)}
              className="px-4 py-1.5 rounded-xl bg-primary text-white text-xs font-semibold hover:opacity-90"
            >
              Review & Submit Order
            </button>
          </div>
        </div>
      )}

      {/* Multi-Item Order Summary Modal */}
      {showOrderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-background shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <h3 className="font-display text-lg font-bold text-foreground">
                Submit Inventory Order
              </h3>
              <button
                type="button"
                onClick={() => setShowOrderModal(false)}
                className="p-1.5 rounded-lg text-muted-foreground hover:bg-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
              <div className="space-y-2.5">
                {orderCart.map(({ item, quantity }) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border p-3 bg-secondary/20"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-foreground truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-muted-foreground font-mono">
                        {item.code || item.sku || "No SKU"} • Available: {item.quantity ?? 0} {item.unit || "Nos"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min={1}
                        value={quantity}
                        onChange={(e) => updateOrderQty(item.id, e.target.value)}
                        className="w-16 px-2 py-1 rounded-lg border border-border bg-background text-sm text-center font-semibold"
                      />
                      <button
                        type="button"
                        onClick={() => removeFromOrderCart(item.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                        title="Remove"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Note / Reason (Optional)
                </label>
                <textarea
                  rows={2}
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="Project name, urgency, or delivery note..."
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-border bg-secondary/10">
              <button
                type="button"
                onClick={() => setShowOrderModal(false)}
                className="px-4 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmitOrder}
                disabled={submittingOrder || orderCart.length === 0}
                className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                {submittingOrder ? "Submitting..." : "Submit Order to Admin"}
              </button>
            </div>
          </div>
        </div>
      )}

      {historyModalItem &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
            <div className="w-full max-w-3xl rounded-2xl border border-border bg-background shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-border bg-gradient-to-r from-primary/5 via-background to-secondary/20">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="h-11 w-11 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                    <History className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-display text-lg font-bold text-foreground truncate">
                        {historyModalItem.name}
                      </h3>
                      {(historyModalItem.code || historyModalItem.sku) && (
                        <span className="inline-flex items-center rounded-md bg-secondary px-2 py-0.5 text-[11px] font-mono font-semibold text-muted-foreground border border-border">
                          SKU: {historyModalItem.code || historyModalItem.sku}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">Item Stock History</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1.5 text-right">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Current Stock
                    </div>
                    <div className="text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {historyModalItem.quantity ?? 0} {historyModalItem.unit || "Nos"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistoryModalItem(null)}
                    className="rounded-lg p-2 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
                    aria-label="Close"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="p-6 max-h-[65vh] overflow-y-auto">
                {historyLoading ? (
                  <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    Loading stock history...
                  </div>
                ) : historyRows.length === 0 ? (
                  <div className="text-center py-12 rounded-xl border border-dashed border-border bg-secondary/10 text-sm text-muted-foreground">
                    No stock history recorded yet for this item.
                  </div>
                ) : (
                  <div className="overflow-auto max-h-[340px] rounded-xl border border-border shadow-xs">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 z-10 bg-secondary/95 backdrop-blur-xs text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
                        <tr>
                          <th className="px-4 py-3 text-left font-semibold w-14">S.No</th>
                          <th className="px-4 py-3 text-left font-semibold">Date (Item In Date)</th>
                          <th className="px-4 py-3 text-right font-semibold">Previous Stock</th>
                          <th className="px-4 py-3 text-right font-semibold">New Stock</th>
                          <th className="px-4 py-3 text-right font-semibold">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {historyRows.map((row, idx) => (
                          <tr
                            key={row.id || idx}
                            className="even:bg-secondary/15 hover:bg-primary/5 transition-colors"
                          >
                            <td className="px-4 py-3 text-muted-foreground tabular-nums font-medium">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-3 text-foreground whitespace-nowrap font-medium">
                              {new Date(row.createdAt).toLocaleString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                                timeZone: "Asia/Kolkata",
                              })}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                              {row.previousStock} {historyModalItem.unit || "Nos"}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums">
                              <span
                                className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${
                                  row.action === "IN"
                                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                    : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                                }`}
                              >
                                {row.action === "IN" ? `+${row.newStock}` : `-${row.newStock}`} {historyModalItem.unit || "Nos"}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums font-bold text-foreground">
                              {row.totalStock} {historyModalItem.unit || "Nos"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-end px-6 py-3 border-t border-border bg-secondary/10">
                <button
                  type="button"
                  onClick={() => setHistoryModalItem(null)}
                  className="px-4 py-1.5 rounded-lg border border-border bg-background text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
