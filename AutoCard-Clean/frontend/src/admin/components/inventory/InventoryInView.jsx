import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { exportStyledExcelWithLogo } from "../../../lib/excelExportHelper.js";
import {
  Folder, FolderPlus, FolderTree, Package, Plus, Search, ChevronRight,
  ChevronDown, ArrowLeft, Edit3, Trash2, Loader2, Layers, AlertCircle,
  FileText, LayoutGrid, List, RefreshCw, X, Box, Sparkles, PackagePlus, Clock, Tag, Boxes, Eye,
  User, Users, ShieldCheck, ArrowRightLeft, Download, MapPin, History
} from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiDelete } from "../../../lib/api.js";
import { getAuthUser } from "../../../lib/auth.js";
import { canPerformAction } from "../../../lib/permissions.js";
import CategoryModal from "./CategoryModal.jsx";
import ItemCardModal from "./ItemCardModal.jsx";
import CategoryProductsModal from "./CategoryProductsModal.jsx";
import ProductQuickViewModal from "./ProductQuickViewModal.jsx";
import MoveHierarchyModal from "./MoveHierarchyModal.jsx";

const resolveImageUrl = (url) => {
  if (!url) return "";
  if (url.startsWith("data:") || url.startsWith("blob:")) return url;
  if (url.startsWith("http://") || url.startsWith("https://")) return url;

  const rawApiUrl = import.meta.env.VITE_API_URL || "";
  let baseOrigin = "";
  if (rawApiUrl) {
    try {
      baseOrigin = new URL(rawApiUrl).origin;
    } catch {
      baseOrigin = rawApiUrl.replace(/\/api\/?$/, "").replace(/\/+$/, "");
    }
  } else if (typeof window !== "undefined" && window.location.hostname === "localhost") {
    baseOrigin = "http://localhost:4000";
  } else {
    baseOrigin = "https://api.techwareautomation.in";
  }
  const cleanPath = url.startsWith("/") ? url : `/${url}`;
  return `${baseOrigin}${cleanPath}`;
};

const fmtDate = (d) => {
  if (!d) return "—";
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return "—";
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, "0");
  const mins = String(date.getMinutes()).padStart(2, "0");
  return `${day}/${month}/${year} ${hours}:${mins}`;
};

// ─── Helper: Build Recursive Category Tree (Up to 4 Levels) ─────────────────
const buildCategoryTree = (categoriesList) => {
  if (!Array.isArray(categoriesList)) return [];
  // Deduplicate categories by ID
  const uniqueList = Array.from(
    new Map(categoriesList.filter(c => c && c.id).map((cat) => [cat.id, cat])).values()
  );
  const map = new Map();
  const roots = [];

  // Pass 1: Clone and map all categories
  uniqueList.forEach((cat) => {
    map.set(cat.id, { ...cat, children: [] });
  });

  // Pass 2: Connect children to parents
  uniqueList.forEach((cat) => {
    const node = map.get(cat.id);
    if (cat.parentId && map.has(cat.parentId) && cat.parentId !== cat.id) {
      map.get(cat.parentId).children.push(node);
    } else {
      roots.push(node);
    }
  });

  return roots;
};

// ─── Helper: Flatten Tree with Full Breadcrumb Path ─────────────────────────
const flattenTreeWithPath = (tree, parentPath = "") => {
  const result = [];
  const traverse = (nodes, currentPath) => {
    nodes.forEach((node) => {
      const fullPath = currentPath ? `${currentPath} > ${node.name}` : node.name;
      result.push({ ...node, fullPath });
      if (node.children && node.children.length > 0) {
        traverse(node.children, fullPath);
      }
    });
  };
  traverse(tree, parentPath);
  return result;
};

// ─── Level Badge Component ──────────────────────────────────────────────────
const getLevelBadge = (level) => {
  switch (level) {
    case 1:
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20">
          Level 1 (Root)
        </span>
      );
    case 2:
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20">
          Level 2 (Sub)
        </span>
      );
    case 3:
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400 border border-amber-200 dark:border-amber-500/20">
          Level 3 (Sub)
        </span>
      );
    case 4:
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20">
          Level 4 (Final)
        </span>
      );
    default:
      return null;
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// Recursive Tree Node Component (Shows Indentation & Hierarchy Connectors)
// ═══════════════════════════════════════════════════════════════════════════
const CategoryTreeNode = ({
  cat,
  level = 1,
  expandedMap,
  toggleExpand,
  onDrillDown,
  onViewProducts,
  onAddSubcategory,
  onAddItem,
  onEdit,
  onDelete,
  onMove,
  searchTerm,
  canCreate = true,
  canEdit = true,
  canDelete = true,
}) => {
  const isExpanded = expandedMap[cat.id] ?? true;
  const hasChildren = cat.children && cat.children.length > 0;
  const childCount = cat.children?.length ?? cat._count?.children ?? 0;
  const itemCount = cat._count?.items ?? cat.items?.length ?? 0;

  // Highlight if matches search
  const isMatch = searchTerm
    ? cat.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (cat.code && cat.code.toLowerCase().includes(searchTerm.toLowerCase()))
    : false;

  return (
    <div className="relative">
      {/* Node Row */}
      <div
        className={`group flex items-center justify-between gap-3 p-3.5 rounded-xl border transition-all ${
          isMatch
            ? "border-primary ring-2 ring-primary/20 bg-primary/5"
            : level === 1
            ? "bg-background border-border hover:border-primary/50 card-shadow"
            : level === 2
            ? "bg-secondary/40 border-border/80 hover:border-primary/40"
            : level === 3
            ? "bg-secondary/25 border-border/60 hover:border-amber-500/40"
            : "bg-secondary/15 border-border/40 hover:border-rose-500/40"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {/* Expand / Collapse Chevron */}
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleExpand(cat.id)}
              className="p-1 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              title={isExpanded ? "Collapse" : "Expand"}
            >
              {isExpanded ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </button>
          ) : (
            <span className="w-6 h-6 flex items-center justify-center text-muted-foreground/30 text-xs">
              •
            </span>
          )}

          {/* Color-coded Folder Icon */}
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
              level === 1
                ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20"
                : level === 2
                ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20"
                : level === 3
                ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20"
            }`}
          >
            <Folder className="h-4 w-4" />
          </div>

          {/* Name, Code & Level */}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                onClick={() => onDrillDown(cat)}
                className="font-bold text-sm text-foreground hover:text-primary transition-colors cursor-pointer truncate"
                title={`Click to open "${cat.name}"`}
              >
                {cat.name}
              </span>

              {cat.code && (
                <span className="font-mono text-[11px] text-muted-foreground px-1.5 py-0.5 rounded bg-secondary border border-border/50">
                  {cat.code}
                </span>
              )}

              {getLevelBadge(level)}
            </div>

            {cat.description && (
              <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5 leading-relaxed">
                {cat.description}
              </p>
            )}
          </div>
        </div>

        {/* Counts & Action Buttons */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground">
            <span className="px-2 py-0.5 rounded-full bg-secondary font-medium">
              {childCount} {childCount === 1 ? "sub" : "subs"}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-secondary font-medium">
              {itemCount} {itemCount === 1 ? "item" : "items"}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {/* View Products */}
            <button
              type="button"
              onClick={() => onViewProducts && onViewProducts(cat)}
              className="p-1.5 rounded-lg border border-primary/30 text-primary hover:bg-primary/10 transition-colors cursor-pointer shadow-xs"
              title="View products in this category"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>

            {/* Open / Drill-Down Button */}
            <button
              type="button"
              onClick={() => onDrillDown(cat)}
              className="px-2.5 py-1 rounded-lg border border-border hover:bg-secondary text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer flex items-center gap-1 shadow-xs"
              title="Open category folder"
            >
              <span>Open</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>

            {/* Add Subcategory (Levels 1 to 3 only) */}
            {canCreate && level < 4 && (
              <button
                type="button"
                onClick={() => onAddSubcategory(cat)}
                className="p-1.5 rounded-lg border border-primary/30 text-primary hover:bg-primary/10 transition-colors cursor-pointer shadow-xs"
                title={`Add Subcategory (Level ${level + 1})`}
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Add Item directly to this category */}
            {canCreate && (
              <button
                type="button"
                onClick={() => onAddItem(cat)}
                className="p-1.5 rounded-lg border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer shadow-xs"
                title="Add item into this category"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Swap / Relocate Category */}
            {canEdit && onMove && (
              <button
                type="button"
                onClick={() => onMove(cat)}
                className="p-1.5 rounded-lg border border-purple-500/30 text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 transition-colors cursor-pointer shadow-xs"
                title="Swap / Relocate Category in Hierarchy"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Edit */}
            {canEdit && (
              <button
                type="button"
                onClick={() => onEdit(cat)}
                className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-blue-600 transition-colors cursor-pointer"
                title="Edit category"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Delete */}
            {canDelete && (
              <button
                type="button"
                onClick={() => onDelete(cat)}
                className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                title="Delete category"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Children branches (Indented with visual connector line) */}
      {hasChildren && isExpanded && (
        <div className="ml-5 pl-4 border-l-2 border-primary/20 space-y-2.5 mt-2.5">
          {cat.children.map((child, cIdx) => (
            <CategoryTreeNode
              key={child.id ? `${child.id}-${cIdx}` : cIdx}
              cat={child}
              level={level + 1}
              expandedMap={expandedMap}
              toggleExpand={toggleExpand}
              onDrillDown={onDrillDown}
              onViewProducts={onViewProducts}
              onAddSubcategory={onAddSubcategory}
              onAddItem={onAddItem}
              onEdit={onEdit}
              onDelete={onDelete}
              onMove={onMove}
              searchTerm={searchTerm}
              canCreate={canCreate}
              canEdit={canEdit}
              canDelete={canDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════
// Main InventoryInView Component
// ═══════════════════════════════════════════════════════════════════════════
const InventoryInView = ({ onBackToHub, assignedUsers: propAssignedUsers, currentUser: propCurrentUser }) => {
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
  // Navigation stack: array of category objects [rootCategory, sub2, sub3, sub4]
  const [navPath, setNavPath] = useState([]);
  const [allCategories, setAllCategories] = useState([]);
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [allInwardItems, setAllInwardItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("all"); // 'all' | '1' | '2' | '3' | '4'
  // Default to 'grid' (Cards) view so product cards, categories, and items are immediately visible!
  const [viewMode, setViewMode] = useState("grid"); // 'grid' | 'tree' | 'table' | 'inward'
  const [expandedNodes, setExpandedNodes] = useState({});

  // Assigned personnel
  const [internalAssignedUsers, setInternalAssignedUsers] = useState(propAssignedUsers || []);
  const [internalCurrentUser, setInternalCurrentUser] = useState(propCurrentUser || null);

  useEffect(() => {
    if (propAssignedUsers && propAssignedUsers.length > 0) {
      setInternalAssignedUsers(propAssignedUsers);
    } else {
      apiGet("/inventory/assigned-users")
        .then((data) => setInternalAssignedUsers(data.inventoryInUsers || []))
        .catch(() => {});
    }

    if (propCurrentUser) {
      setInternalCurrentUser(propCurrentUser);
    } else {
      setInternalCurrentUser(getAuthUser());
    }
  }, [propAssignedUsers, propCurrentUser]);

  // Modals state
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [modalParentCategory, setModalParentCategory] = useState(null);
  const [categoryToEdit, setCategoryToEdit] = useState(null);

  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [itemTargetCategory, setItemTargetCategory] = useState(null);
  const [itemToEdit, setItemToEdit] = useState(null);

  // View Category Products Modal
  const [viewingCategoryProducts, setViewingCategoryProducts] = useState(null);
  const [categoryProductsRefresh, setCategoryProductsRefresh] = useState(0);

  // Quick Product View Modal
  const [viewingProductQuickView, setViewingProductQuickView] = useState(null);

  // Move / Swap Hierarchy Modal
  const [moveModalTarget, setMoveModalTarget] = useState(null); // { type: 'item'|'category', data: obj }

  // Delete confirmations
  const [deleteCatTarget, setDeleteCatTarget] = useState(null);
  const [deleteItemTarget, setDeleteItemTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Current category is the last item in navPath (or null if at root)
  const currentCategory = navPath.length > 0 ? navPath[navPath.length - 1] : null;
  const currentLevel = currentCategory ? (currentCategory.level || 1) : 0;
  const canAddSubcategory = currentLevel < 4;

  const canCreate = canPerformAction("inventory-in", "create");
  const canEdit = canPerformAction("inventory-in", "edit");
  const canDelete = canPerformAction("inventory-in", "delete");

  // Helper to format exact warehouse and rack/shelf location
  const getExactLocation = (item) => {
    const w = (item?.warehouse || "").trim();
    const l = (item?.location || "").trim();
    if (w && l) return `${w} (${l})`;
    if (l) return l;
    if (w) return w;
    return "—";
  };

  // ─── Export Category & Items to Excel (.csv / .xls) ───────────────────────
  const handleExportCategoryExcel = async (catArg = currentCategory) => {
    try {
      const targetCategory = (catArg && typeof catArg === "object" && catArg.id) ? catArg : (typeof catArg === "string" ? { name: catArg } : currentCategory);
      const isRootLevel = !targetCategory;
      const categoryName = isRootLevel ? "All_Root_Categories" : (targetCategory.name || "Category").replace(/\s+/g, "_");

      // Build descendant IDs set if category is selected
      let targetCatIds = null;
      if (targetCategory?.id) {
        targetCatIds = new Set([targetCategory.id]);
        let added = true;
        while (added) {
          added = false;
          allCategories.forEach((c) => {
            if (c?.parentId && targetCatIds.has(c.parentId) && !targetCatIds.has(c.id)) {
              targetCatIds.add(c.id);
              added = true;
            }
          });
        }
      }

      // Filter items belonging to target category or all inward items, respecting active search and levelFilter
      let targetItems = isRootLevel
        ? allInwardItems
        : allInwardItems.filter((i) => (i.categoryId && targetCatIds.has(i.categoryId)) || i.categoryRef?.id === targetCategory.id);

      if (levelFilter !== "all") {
        targetItems = targetItems.filter((i) => {
          const itemLevel = i.categoryRef?.level ? String(i.categoryRef.level) : "1";
          return itemLevel === String(levelFilter);
        });
      }

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        targetItems = targetItems.filter((i) => {
          const nameMatch = (i.name || "").toLowerCase().includes(q);
          const codeMatch = ((i.code || "") && (i.code || "").toLowerCase().includes(q)) ||
                            ((i.sku || "") && (i.sku || "").toLowerCase().includes(q));
          const compMatch = (i.companyName || "").toLowerCase().includes(q);
          const vendMatch = (i.vendorName || "").toLowerCase().includes(q);
          const locMatch = ((i.location || "") && (i.location || "").toLowerCase().includes(q)) ||
                           ((i.warehouse || "") && (i.warehouse || "").toLowerCase().includes(q));
          return nameMatch || codeMatch || compMatch || vendMatch || locMatch;
        });
      }

      if (!targetItems || targetItems.length === 0) {
        toast.info(`No items found matching the current filter under ${isRootLevel ? "Root Inventory" : targetCategory.name} to export.`);
        return;
      }

      // Map categories lookup for resolving root 1, 2, 3, 4
      const catMap = new Map(allCategories.map((c) => [c.id, c]));
      const resolveRoots = (item) => {
        let r1 = "—", r2 = "—", r3 = "—", r4 = "—";
        let curr = item.categoryRef || (item.categoryId ? catMap.get(item.categoryId) : null);
        if (!curr) {
          if (item.category) r1 = item.category;
          return { r1, r2, r3, r4 };
        }
        const chain = [];
        const visited = new Set();
        while (curr && !visited.has(curr.id)) {
          visited.add(curr.id);
          chain.unshift(curr);
          curr = curr.parentId ? catMap.get(curr.parentId) : curr.parent;
        }
        if (chain.length > 0) r1 = chain[0]?.name || "—";
        if (chain.length > 1) r2 = chain[1]?.name || "—";
        if (chain.length > 2) r3 = chain[2]?.name || "—";
        if (chain.length > 3) r4 = chain[3]?.name || "—";
        return { r1, r2, r3, r4 };
      };

      const escapeCsv = (val) => {
        if (val === null || val === undefined) return '""';
        const str = String(val).replace(/"/g, '""');
        return `"${str}"`;
      };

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

      const headers = [
        "S.No",
        "Root 1",
        "Root 2",
        "Root 3",
        "Root 4",
        "Item Name",
        "SKU / Code",
        "Technical Specification",
        "Quantity",
        "Min Stock",
        "Location",
      ];

      // Group items by Root 1
      const groupedByRoot1 = new Map();
      targetItems.forEach((item) => {
        const roots = resolveRoots(item);
        const r1Key = roots.r1 && roots.r1 !== "—" ? roots.r1 : "General";
        if (!groupedByRoot1.has(r1Key)) {
          groupedByRoot1.set(r1Key, []);
        }
        groupedByRoot1.get(r1Key).push({ item, roots });
      });

      const colWidths = [8, 18, 18, 18, 18, 32, 16, 36, 12, 12, 22];
      const rightAlignCols = [8, 9];
      const centerAlignCols = [0];

      const sheets = [];

      // Sheet 1: Master Consolidated
      const masterRows = targetItems.map((item, idx) => {
        const roots = resolveRoots(item);
        return [
          idx + 1,
          roots.r1,
          roots.r2,
          roots.r3,
          roots.r4,
          item.name || "—",
          item.code || item.sku || "—",
          getSpecsText(item.specifications) || item.description || "—",
          Number(item.quantity || 0),
          Number(item.minStock || 5),
          getExactLocation(item),
        ];
      });

      const totalUnits = targetItems.reduce((acc, i) => acc + Number(i.quantity || 0), 0);
      const masterSubtotal = [
        "",
        "",
        "",
        "",
        "",
        "GRAND TOTAL QUANTITY:",
        "",
        "",
        totalUnits,
        "",
        "",
      ];

      sheets.push({
        name: "All Categories",
        title: "Central Inventory Master Catalog",
        subtitle: `Scope: ${isRootLevel ? "All Categories" : targetCategory.name}  |  Total SKUs: ${targetItems.length}`,
        headers,
        rows: masterRows,
        subtotalRow: masterSubtotal,
        colWidths,
        rightAlignCols,
        centerAlignCols,
      });

      // Individual Root Level 1 Category Tabs
      groupedByRoot1.forEach((entries, r1Name) => {
        const catRows = entries.map(({ item, roots }, idx) => [
          idx + 1,
          roots.r1,
          roots.r2,
          roots.r3,
          roots.r4,
          item.name || "—",
          item.code || item.sku || "—",
          getSpecsText(item.specifications) || item.description || "—",
          Number(item.quantity || 0),
          Number(item.minStock || 5),
          getExactLocation(item),
        ]);

        const catUnits = entries.reduce((acc, { item }) => acc + Number(item.quantity || 0), 0);
        const catSubtotal = [
          "",
          "",
          "",
          "",
          "",
          `SUBTOTAL (${r1Name}):`,
          "",
          "",
          catUnits,
          "",
          "",
        ];

        sheets.push({
          name: r1Name,
          title: `Category Catalog: ${r1Name}`,
          subtitle: `Category: ${r1Name}  |  Total SKUs: ${entries.length}  |  Units: ${catUnits}`,
          headers,
          rows: catRows,
          subtotalRow: catSubtotal,
          colWidths,
          rightAlignCols,
          centerAlignCols,
        });
      });

      await exportStyledExcelWithLogo({
        filename: `Inventory_${categoryName}_${new Date().toISOString().slice(0, 10)}.xlsx`,
        sheets,
      });
      toast.success(`Inventory exported to Excel with company logo & root tabs!`);
    } catch (err) {
      console.error("Export Excel error:", err);
      toast.error("Failed to export Excel.");
    }
  };

  // ─── Export Category & Items to PDF (Printable Report) ─────────────────────
  const handleExportCategoryPDF = async (targetCategory = currentCategory) => {
    try {
      const isRootLevel = !targetCategory;
      const categoryName = isRootLevel ? "Root Inventory Catalog (All Categories)" : (targetCategory.name || "Category");

      let targetCatIds = null;
      if (targetCategory?.id) {
        targetCatIds = new Set([targetCategory.id]);
        let added = true;
        while (added) {
          added = false;
          allCategories.forEach((c) => {
            if (c?.parentId && targetCatIds.has(c.parentId) && !targetCatIds.has(c.id)) {
              targetCatIds.add(c.id);
              added = true;
            }
          });
        }
      }

      let targetItems = isRootLevel
        ? allInwardItems
        : allInwardItems.filter((i) => (i.categoryId && targetCatIds.has(i.categoryId)) || i.categoryRef?.id === targetCategory.id);

      if (levelFilter !== "all") {
        targetItems = targetItems.filter((i) => {
          const itemLevel = i.categoryRef?.level ? String(i.categoryRef.level) : "1";
          return itemLevel === String(levelFilter);
        });
      }

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        targetItems = targetItems.filter((i) => {
          const nameMatch = (i.name || "").toLowerCase().includes(q);
          const codeMatch = ((i.code || "") && (i.code || "").toLowerCase().includes(q)) ||
                            ((i.sku || "") && (i.sku || "").toLowerCase().includes(q));
          const compMatch = (i.companyName || "").toLowerCase().includes(q);
          const vendMatch = (i.vendorName || "").toLowerCase().includes(q);
          const locMatch = ((i.location || "") && (i.location || "").toLowerCase().includes(q)) ||
                           ((i.warehouse || "") && (i.warehouse || "").toLowerCase().includes(q));
          return nameMatch || codeMatch || compMatch || vendMatch || locMatch;
        });
      }

      if (!targetItems || targetItems.length === 0) {
        toast.info(`No items found matching the current filter under ${isRootLevel ? "Root Inventory" : targetCategory.name} to export.`);
        return;
      }

      const catMap = new Map(allCategories.map((c) => [c.id, c]));
      const resolveRoots = (item) => {
        let r1 = "—", r2 = "—", r3 = "—", r4 = "—";
        let curr = item.categoryRef || (item.categoryId ? catMap.get(item.categoryId) : null);
        if (!curr) {
          if (item.category) r1 = item.category;
          return { r1, r2, r3, r4 };
        }
        const chain = [];
        const visited = new Set();
        while (curr && !visited.has(curr.id)) {
          visited.add(curr.id);
          chain.unshift(curr);
          curr = curr.parentId ? catMap.get(curr.parentId) : curr.parent;
        }
        if (chain.length > 0) r1 = chain[0]?.name || "—";
        if (chain.length > 1) r2 = chain[1]?.name || "—";
        if (chain.length > 2) r3 = chain[2]?.name || "—";
        if (chain.length > 3) r4 = chain[3]?.name || "—";
        return { r1, r2, r3, r4 };
      };

      const printWin = window.open("", "_blank", "width=1200,height=850");
      if (!printWin) {
        toast.error("Popup blocked! Please allow popups to download or print PDF.");
        return;
      }

      const totalValuation = targetItems.reduce((acc, i) => acc + ((i.quantity || 0) * (i.costPrice || 0)), 0);
      const totalUnits = targetItems.reduce((acc, i) => acc + Number(i.quantity || 0), 0);

      // Group items by Root 1
      const groupedByRoot1 = new Map();
      targetItems.forEach((item) => {
        const roots = resolveRoots(item);
        const r1Key = roots.r1 || "Unassigned";
        if (!groupedByRoot1.has(r1Key)) {
          groupedByRoot1.set(r1Key, []);
        }
        groupedByRoot1.get(r1Key).push({ item, roots });
      });

      let globalItemIndex = 0;
      const rootSectionsHtml = Array.from(groupedByRoot1.entries())
        .map(([r1Name, groupItems], groupIdx) => {
          const groupUnits = groupItems.reduce((acc, { item }) => acc + Number(item.quantity || 0), 0);
          const groupVal = groupItems.reduce((acc, { item }) => acc + ((item.quantity || 0) * (item.costPrice || 0)), 0);

          const groupRowsHtml = groupItems
            .map(({ item, roots }) => {
              globalItemIndex += 1;
              const qty = Number(item.quantity || 0);
              const minS = Number(item.minStock || 5);

              return `
                <tr style="border-bottom: 1px solid #e2e8f0; font-size: 11px;">
                  <td style="padding: 7px 6px; text-align: center; color: #64748b; font-weight: bold;">${globalItemIndex}</td>
                  <td style="padding: 7px 8px; color: #1e3a8a; font-weight: 700;">${roots.r1}</td>
                  <td style="padding: 7px 8px; color: #4338ca;">${roots.r2}</td>
                  <td style="padding: 7px 8px; color: #b45309;">${roots.r3}</td>
                  <td style="padding: 7px 8px; color: #be123c;">${roots.r4}</td>
                  <td style="padding: 7px 8px; font-weight: 600;">
                    <div>${item.name || "—"}</div>
                    ${item.code || item.sku ? `<div style="font-size: 9px; font-family: monospace; color: #64748b;">${item.code || item.sku}</div>` : ""}
                  </td>
                  <td style="padding: 7px 8px; color: #334155; font-size: 13px; font-weight: 600; max-width: 220px;">${(() => { try { let r = item.specifications; if (typeof r === "string") r = JSON.parse(r); if (Array.isArray(r)) return r.filter((s) => s && (s.key || s.value)).map((s) => `${s.key || ""}: ${s.value || ""}`.trim()).join(", ") || item.description || "—"; if (r && typeof r === "object") return Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(", ") || item.description || "—"; } catch {} return item.description || "—"; })()}</td>
                  <td style="padding: 7px 8px; text-align: right; font-weight: 700; color: ${qty === 0 ? '#e11d48' : '#0f172a'};">${qty} ${item.unit || "Nos"}</td>
                  <td style="padding: 7px 8px; text-align: right; color: #64748b;">${minS}</td>
                  <td style="padding: 7px 8px; color: #334155; font-size: 11px; font-weight: 600;">${getExactLocation(item)}</td>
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
                  <span>Total Qty: <strong>${groupUnits}</strong></span>
                  ${groupVal > 0 ? `<span>Valuation: <strong>₹${groupVal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>` : ''}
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
                    <th>Item</th>
                    <th>Technical Specification</th>
                    <th style="text-align: right;">Qty</th>
                    <th style="text-align: right;">Min Qty</th>
                    <th>Location</th>
                  </tr>
                </thead>
                <tbody>
                  ${groupRowsHtml}
                  <tr style="background: #f8fafc; font-weight: bold; border-top: 2px solid #cbd5e1; font-size: 11px;">
                    <td colspan="7" style="padding: 8px; text-align: right; color: #475569;">SUBTOTAL FOR ROOT 1 (${r1Name}):</td>
                    <td style="padding: 8px; text-align: right; color: #1e3a8a; font-weight: 800;">${groupUnits}</td>
                    <td colspan="2"></td>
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
            <title>${categoryName} - Techware Inventory Report</title>
            <meta charset="utf-8" />
            <style>
              tbody td { font-size: 13px !important; font-weight: 700 !important; }
              @page {
                size: A4 landscape;
                margin: 10mm 10mm;
              }
              body {
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                color: #0f172a;
                margin: 0;
                padding: 16px;
                background: #fff;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }
              .header-bar {
                display: flex;
                justify-content: space-between;
                align-items: center;
                border-bottom: 2px solid #2563eb;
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
              .title {
                font-size: 18px;
                font-weight: 800;
                color: #0f172a;
                margin: 0 0 2px 0;
              }
              .subtitle {
                font-size: 11px;
                color: #64748b;
                margin: 0;
              }
              .summary-box {
                display: flex;
                gap: 20px;
                margin-bottom: 16px;
                background: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 8px;
                padding: 10px 14px;
                font-size: 11px;
              }
              .summary-item {
                display: flex;
                flex-direction: column;
              }
              .summary-item span:first-child {
                color: #64748b;
                font-weight: 500;
              }
              .summary-item span:last-child {
                color: #0f172a;
                font-weight: 700;
                font-size: 13px;
              }
              .root-section {
                margin-bottom: 24px;
              }
              .root-category-banner {
                background: #f1f5f9;
                border-left: 4px solid #2563eb;
                padding: 8px 12px;
                margin-bottom: 8px;
                display: flex;
                justify-content: space-between;
                align-items: center;
                border-radius: 0 6px 6px 0;
              }
              .banner-left {
                display: flex;
                align-items: center;
                gap: 8px;
              }
              .root-badge {
                font-size: 9px;
                font-weight: 800;
                background: #2563eb;
                color: #fff;
                padding: 2px 6px;
                border-radius: 4px;
                letter-spacing: 0.05em;
              }
              .root-name {
                font-size: 14px;
                font-weight: 800;
                color: #1e3a8a;
              }
              .banner-right {
                font-size: 11px;
                color: #475569;
                display: flex;
                align-items: center;
                gap: 16px;
              }
              .btn-print-cat {
                background: #2563eb;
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
                background: #1d4ed8;
              }
              table {
                width: 100%;
                border-collapse: collapse;
                margin-bottom: 12px;
              }
              th {
                background: #f8fafc;
                color: #334155;
                padding: 8px;
                font-size: 10px;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.03em;
                border-top: 1px solid #cbd5e1;
                border-bottom: 2px solid #cbd5e1;
                text-align: left;
              }
              @media print {
                .no-print { display: none !important; }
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
            <div class="no-print" style="margin-bottom: 14px; display: flex; gap: 10px;">
              <button onclick="window.print()" style="padding: 8px 16px; background: #2563eb; color: #fff; border: none; border-radius: 6px; font-weight: bold; cursor: pointer;">Print / Save as PDF</button>
              <button onclick="window.close()" style="padding: 8px 16px; background: #e2e8f0; color: #0f172a; border: none; border-radius: 6px; font-weight: bold; cursor: pointer;">Close</button>
            </div>

            <div class="header-bar">
              <div class="company-brand-area">
                <img src="/techwareLogo.png" alt="Techware Automation" class="company-logo-img" onerror="this.src='/techwareLogo.svg'" />
                <div>
                  <h1 class="title">${categoryName}</h1>
                  <p class="subtitle">Techware Automation (India) — Central Inventory Catalog</p>
                </div>
              </div>
              <div style="text-align: right; font-size: 11px; color: #64748b;">
                <div>Generated: <strong>${new Date().toLocaleString("en-IN")}</strong></div>
                <div>Scope: <strong>${isRootLevel ? "All Root Categories" : `Category: ${targetCategory.name}`}</strong></div>
              </div>
            </div>

            <div class="summary-box">
              <div class="summary-item">
                <span>Root Level 1 Categories</span>
                <span>${groupedByRoot1.size} Groups</span>
              </div>
              <div class="summary-item">
                <span>Total SKUs Listed</span>
                <span>${targetItems.length} Products</span>
              </div>
              <div class="summary-item">
                <span>Total Quantity in Stock</span>
                <span>${totalUnits} Units</span>
              </div>
              <div class="summary-item">
                <span>Total Stock Valuation</span>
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
                // Restore all sections after print dialog closes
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
    } catch (err) {
      console.error("Export PDF error:", err);
      toast.error("Failed to export PDF.");
    }
  };

  // Build recursive category tree from all categories
  const categoryTree = useMemo(() => buildCategoryTree(allCategories), [allCategories]);

  // Flattened tree for Table View with complete breadcrumb paths
  const flattenedCategories = useMemo(() => {
    const list = flattenTreeWithPath(categoryTree);
    return list.filter((cat) => {
      if (levelFilter !== "all" && String(cat.level) !== String(levelFilter)) {
        return false;
      }
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        (cat.name || "").toLowerCase().includes(q) ||
        (cat.fullPath || "").toLowerCase().includes(q) ||
        (cat.code && cat.code.toLowerCase().includes(q))
      );
    });
  }, [categoryTree, search, levelFilter]);

  const filteredInwardLogs = useMemo(() => {
    if (!search.trim()) return allInwardItems;
    const q = search.trim().toLowerCase();
    return allInwardItems.filter((i) => {
      const nameMatch = (i.name || "").toLowerCase().includes(q);
      const codeMatch = (i.code || i.sku || "").toLowerCase().includes(q);
      const catMatch = (i.categoryRef?.name || i.category || "").toLowerCase().includes(q);
      const locMatch = (i.location || i.warehouse || "").toLowerCase().includes(q);
      return nameMatch || codeMatch || catMatch || locMatch;
    });
  }, [allInwardItems, search]);

  // Toggle node expand/collapse
  const toggleExpand = (id) => {
    setExpandedNodes((prev) => ({
      ...prev,
      [id]: !(prev[id] ?? true),
    }));
  };

  const expandAll = () => {
    const allExpanded = {};
    allCategories.forEach((c) => {
      allExpanded[c.id] = true;
    });
    setExpandedNodes(allExpanded);
  };

  const collapseAll = () => {
    const allCollapsed = {};
    allCategories.forEach((c) => {
      allCollapsed[c.id] = false;
    });
    setExpandedNodes(allCollapsed);
  };

  // Load inventory data
  const loadData = async (isBackground = false) => {
    if (!isBackground) {
      setLoading(true);
    }
    try {
      // 1. Fetch all categories so tree and counts are always up-to-date
      const [catsRes, allItemsRes] = await Promise.all([
        apiGet("/inventory/categories"),
        apiGet("/inventory/items"),
      ]);
      const rawCats = catsRes?.categories || [];
      const cats = Array.from(new Map(rawCats.filter((c) => c && c.id).map((c) => [c.id, c])).values());
      setAllCategories(cats);

      const rawAllItems = allItemsRes?.items || [];
      const uniqueAllItems = Array.from(new Map(rawAllItems.filter((i) => i && i.id).map((i) => [i.id, i])).values());
      setAllInwardItems(uniqueAllItems);

      // 2. Filter categories for CURRENT level in Folder Cards View
      if (!currentCategory) {
        // At Root level: only show Level 1 root categories
        const roots = cats.filter((c) => !c.parentId || c.level === 1);
        setCategories(roots);

        // Load root-level direct items
        const itemsRes = await apiGet("/inventory/items?rootOnly=true");
        const rawItems = itemsRes?.items || [];
        const uniqueItems = Array.from(new Map(rawItems.filter((i) => i && i.id).map((i) => [i.id, i])).values());
        setItems(uniqueItems);
      } else {
        // Inside a category: only show direct children of currentCategory
        const directChildren = cats.filter((c) => c.parentId === currentCategory.id);
        setCategories(directChildren);

        // Load direct items in this category
        const itemsRes = await apiGet(`/inventory/items?categoryId=${currentCategory.id}`);
        const rawItems = itemsRes?.items || [];
        const uniqueItems = Array.from(new Map(rawItems.filter((i) => i && i.id).map((i) => [i.id, i])).values());
        setItems(uniqueItems);
      }
      setCategoryProductsRefresh((prev) => prev + 1);
    } catch (err) {
      if (!isBackground) {
        toast.error(err.message || "Failed to load inventory data.");
      }
    } finally {
      if (!isBackground) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadData(false);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadData(true);
      }
    }, 10000);

    const handleFocus = () => {
      if (document.visibilityState === "visible") {
        loadData(true);
      }
    };
    window.addEventListener("visibilitychange", handleFocus);
    window.addEventListener("focus", handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener("visibilitychange", handleFocus);
      window.removeEventListener("focus", handleFocus);
    };
  }, [currentCategory?.id]);

  // Navigation handlers
  const handleDrillDown = (cat) => {
    setSearch("");
    // In folder cards mode, drill into category
    setNavPath((prev) => [...prev, cat]);
    // Switch to folder grid view when drilling into a folder
    if (viewMode === "tree") {
      setViewMode("grid");
    }
  };

  const handleBreadcrumbClick = (index) => {
    setSearch("");
    if (index === -1) {
      setNavPath([]);
    } else {
      setNavPath((prev) => prev.slice(0, index + 1));
    }
  };

  const handleBack = () => {
    setSearch("");
    setNavPath((prev) => prev.slice(0, prev.length - 1));
  };

  // Delete category
  const handleDeleteCategory = async () => {
    if (!deleteCatTarget || deleting) return;
    setDeleting(true);
    try {
      await apiDelete(`/inventory/categories/${deleteCatTarget.id}`);
      toast.success("Category deleted.");
      setDeleteCatTarget(null);
      // If we deleted the current category or an ancestor, reset nav
      if (navPath.some((c) => c.id === deleteCatTarget.id)) {
        setNavPath([]);
      }
      loadData();
    } catch (err) {
      toast.error(err.message || "Failed to delete category.");
    } finally {
      setDeleting(false);
    }
  };

  // Delete item
  const handleDeleteItem = async () => {
    if (!deleteItemTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await apiDelete(`/inventory/items/${deleteItemTarget.id}`);
      const deleterName = res?.deletedByName || "Admin";
      toast.success(res?.message || `Item deleted by ${deleterName}.`);
      setDeleteItemTarget(null);
      loadData();
    } catch (err) {
      toast.error(err.message || "Failed to delete item.");
    } finally {
      setDeleting(false);
    }
  };

  // Filter categories by search and Level (1, 2, 3, 4, or all)
  // When search or levelFilter is active, search across allCategories so users can find subcategories at Level 2, 3, 4 even from root view!
  const sourceCategories = (search.trim() || levelFilter !== "all") ? allCategories : categories;

  const filteredCategories = sourceCategories.filter((cat) => {
    const catLevel = cat.level || 1;
    if (levelFilter !== "all" && String(catLevel) !== String(levelFilter)) {
      return false;
    }
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      (cat.name || "").toLowerCase().includes(q) ||
      (cat.code && cat.code.toLowerCase().includes(q)) ||
      (cat.description && cat.description.toLowerCase().includes(q))
    );
  });

  // Filter items by search and Level (1, 2, 3, 4, or all)
  // When inside a category, use items. At root level without active search/filter, use items (which holds root-only items).
  // When actively searching or filtering by level across the whole catalog, use allInwardItems.
  const sourceItems = currentCategory
    ? items
    : (search.trim() || levelFilter !== "all")
    ? allInwardItems
    : items;

  const filteredItems = sourceItems.filter((i) => {
    // Level filtering for items (checks item's category level or direct root item level 1)
    const itemLevel = i.categoryRef?.level ? String(i.categoryRef.level) : "1";
    if (levelFilter !== "all" && itemLevel !== String(levelFilter)) {
      return false;
    }

    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    const nameMatch = (i.name || "").toLowerCase().includes(q);
    const codeMatch =
      ((i.code || "") && (i.code || "").toLowerCase().includes(q)) ||
      ((i.sku || "") && (i.sku || "").toLowerCase().includes(q));
    const compMatch = (i.companyName || "").toLowerCase().includes(q);
    const vendMatch = (i.vendorName || "").toLowerCase().includes(q);
    const locMatch =
      ((i.location || "") && (i.location || "").toLowerCase().includes(q)) ||
      ((i.warehouse || "") && (i.warehouse || "").toLowerCase().includes(q));
    const unitMatch = (i.unit || "").toLowerCase().includes(q);
    const createdByMatch = (i.createdByName || "").toLowerCase().includes(q);

    // Check all ancestor category names in the hierarchy chain (L1 -> L2 -> L3 -> L4)
    let catChainMatch = false;
    let currCat = i.categoryRef;
    while (currCat) {
      if (
        (currCat.name && currCat.name.toLowerCase().includes(q)) ||
        (currCat.code && currCat.code.toLowerCase().includes(q))
      ) {
        catChainMatch = true;
        break;
      }
      currCat = currCat.parent;
    }

    let specMatch = false;
    if (Array.isArray(i.specifications)) {
      specMatch = i.specifications.some(
        (s) =>
          (s?.key && s.key.toLowerCase().includes(q)) ||
          (s?.value && String(s.value).toLowerCase().includes(q))
      );
    } else if (i.specifications && typeof i.specifications === "object") {
      specMatch = Object.entries(i.specifications).some(
        ([k, v]) =>
          k.toLowerCase().includes(q) || String(v).toLowerCase().includes(q)
      );
    }

    return (
      nameMatch ||
      codeMatch ||
      compMatch ||
      vendMatch ||
      locMatch ||
      unitMatch ||
      createdByMatch ||
      catChainMatch ||
      specMatch
    );
  });

  return (
    <div className="space-y-6">
      {/* ─── Assigned Access Personnel & Active Operator Bar (Admin Only) ─── */}
      {internalCurrentUser?.role === "ADMIN" && (
        <div className="flex items-center justify-between flex-wrap gap-3 bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200/70 dark:border-blue-900/40 rounded-2xl p-3 px-4 text-xs card-shadow">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 font-bold text-foreground">
              <ShieldCheck className="h-4 w-4 text-blue-600" />
              <span>Assigned Module Access (Inventory In):</span>
            </div>
            {internalAssignedUsers.length > 0 ? (
              internalAssignedUsers.map((u) => (
                <span
                  key={u.id}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200 font-semibold text-xs border border-blue-300 dark:border-blue-800"
                >
                  <User className="h-3 w-3" />
                  {u.fullName} {u.role === "ADMIN" ? "(Admin)" : ""}
                </span>
              ))
            ) : (
              <span className="text-muted-foreground italic">Admin Only</span>
            )}
          </div>
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <span>Operator:</span>
            <strong className="text-foreground">{internalCurrentUser.fullName}</strong>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-secondary uppercase font-semibold text-muted-foreground">
              {internalCurrentUser.role}
            </span>
          </div>
        </div>
      )}

      {/* ─── Breadcrumb Navigation & Action Buttons ────────────────── */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 bg-background border border-border rounded-2xl p-3.5 sm:p-4 card-shadow">
        <div className="flex items-center gap-2 flex-wrap text-sm min-w-0 flex-1">
          {navPath.length === 0 && onBackToHub && (
            <button
              type="button"
              onClick={onBackToHub}
              className="mr-1 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border hover:bg-secondary text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
              title="Back to Inventory Submodules"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Hub</span>
            </button>
          )}

          {navPath.length > 0 && (
            <button
              type="button"
              onClick={handleBack}
              className="mr-1 p-1.5 rounded-lg border border-border hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
              title="Go Back"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => handleBreadcrumbClick(-1)}
            className={`font-semibold cursor-pointer hover:text-primary transition-colors truncate ${
              navPath.length === 0 ? "text-primary" : "text-muted-foreground"
            }`}
          >
            Inventory In
          </button>

          {navPath.map((crumb, idx) => {
            const isLast = idx === navPath.length - 1;
            return (
              <div key={crumb.id ? `crumb-${crumb.id}-${idx}` : `crumb-${idx}`} className="flex items-center gap-1.5 max-w-full">
                <ChevronRight className="h-4 w-4 text-muted-foreground/60 shrink-0" />
                <button
                  type="button"
                  onClick={() => handleBreadcrumbClick(idx)}
                  className={`font-semibold cursor-pointer transition-colors truncate max-w-[140px] sm:max-w-[200px] ${
                    isLast
                      ? "text-primary hover:underline"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {crumb.name}
                </button>
                {isLast && getLevelBadge(crumb.level || idx + 1)}
              </div>
            );
          })}
        </div>

        {/* Global actions in current level */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
          <button
            type="button"
            onClick={loadData}
            className="p-2 sm:p-2.5 rounded-xl border border-border hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
            title="Refresh View"
          >
            <RefreshCw className="h-4 w-4" />
          </button>

          {/* Export Excel (CSV) */}
          <button
            type="button"
            onClick={() => handleExportCategoryExcel(currentCategory)}
            className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold transition-all shadow-xs cursor-pointer whitespace-nowrap shrink-0"
            title={currentCategory ? `Export products under ${currentCategory.name} to Excel (CSV)` : "Export entire inventory to Excel (CSV) with Root 1-4"}
          >
            <Download className="h-4 w-4" />
            <span>Excel</span>
          </button>

          {/* Export PDF */}
          <button
            type="button"
            onClick={() => handleExportCategoryPDF(currentCategory)}
            className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition-all shadow-xs cursor-pointer whitespace-nowrap shrink-0"
            title={currentCategory ? `Export products under ${currentCategory.name} to printable PDF` : "Export entire inventory to PDF report with Root 1-4"}
          >
            <FileText className="h-4 w-4" />
            <span>PDF</span>
          </button>

          {/* Add Category / Subcategory button */}
          {canCreate && (
            canAddSubcategory ? (
              <button
                type="button"
                onClick={() => {
                  setCategoryToEdit(null);
                  setModalParentCategory(currentCategory);
                  setIsCategoryModalOpen(true);
                }}
                className="px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl border border-primary/40 bg-primary/5 hover:bg-primary/10 text-primary text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer shadow-xs whitespace-nowrap"
              >
                <FolderPlus className="h-4 w-4 shrink-0" />
                <span>{currentLevel === 0 ? "Add Root Category" : `Add Subcategory (L${currentLevel + 1})`}</span>
              </button>
            ) : (
              <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5 shrink-0">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>Max Level 4 Reached</span>
              </div>
            )
          )}

          {/* Add Item button */}
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setItemToEdit(null);
                setItemTargetCategory(currentCategory);
                setIsItemModalOpen(true);
              }}
              className="bg-[#1e3a5f] hover:bg-[#162b45] text-white text-xs sm:text-sm font-semibold px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" /> <span>Add Item</span>
            </button>
          )}
        </div>
      </div>

      {/* ─── Search & View Switcher ───────────────────────────────── */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-background border border-border rounded-2xl p-3 sm:p-4 card-shadow">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:max-w-2xl flex-1">
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search product, SKU, specs, category..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-4 py-2 pl-9 pr-8 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full hover:bg-secondary text-muted-foreground hover:text-foreground cursor-pointer"
                title="Clear Search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Level 1, 2, 3, 4 Filter Buttons */}
          <div className="flex items-center gap-1 bg-secondary/50 p-1 rounded-xl border border-border overflow-x-auto shrink-0 scrollbar-none">
            <button
              type="button"
              onClick={() => setLevelFilter("all")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                levelFilter === "all"
                  ? "bg-background text-foreground shadow-xs border border-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All Levels
            </button>
            <button
              type="button"
              onClick={() => setLevelFilter("1")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                levelFilter === "1"
                  ? "bg-blue-500 text-white shadow-xs"
                  : "text-blue-600 dark:text-blue-400 hover:bg-blue-500/10"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-blue-300 inline-block" />
              L1 Root
            </button>
            <button
              type="button"
              onClick={() => setLevelFilter("2")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                levelFilter === "2"
                  ? "bg-indigo-500 text-white shadow-xs"
                : "text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-300 inline-block" />
              L2 Sub
            </button>
            <button
              type="button"
              onClick={() => setLevelFilter("3")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                levelFilter === "3"
                  ? "bg-amber-500 text-white shadow-xs"
                  : "text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 inline-block" />
              L3 Sub
            </button>
            <button
              type="button"
              onClick={() => setLevelFilter("4")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                levelFilter === "4"
                  ? "bg-rose-500 text-white shadow-xs"
                  : "text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-rose-300 inline-block" />
              L4 Final
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap justify-between sm:justify-end w-full md:w-auto">
          {viewMode === "tree" && (
            <div className="flex items-center gap-1.5 text-xs shrink-0">
              <button
                type="button"
                onClick={expandAll}
                className="px-2.5 py-1 rounded-lg border border-border hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer text-xs"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="px-2.5 py-1 rounded-lg border border-border hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer text-xs"
              >
                Collapse All
              </button>
            </div>
          )}

          {/* View Mode Switcher: Tree View vs Folder Cards vs Table List */}
          <div className="border border-border rounded-xl p-1 flex items-center bg-secondary/40 gap-1 overflow-x-auto max-w-full scrollbar-none">
            <button
              type="button"
              onClick={() => setViewMode("tree")}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === "tree"
                  ? "bg-background text-primary shadow-xs font-bold ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Interactive Hierarchy Tree View"
            >
              <FolderTree className="h-3.5 w-3.5" />
              <span>Hierarchy Tree</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === "grid"
                  ? "bg-background text-primary shadow-xs font-bold ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Folder Cards (Drill-Down)"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Cards</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === "table"
                  ? "bg-background text-primary shadow-xs font-bold ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Hierarchical Table View"
            >
              <List className="h-3.5 w-3.5" />
              <span>Table</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode("inward")}
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === "inward"
                  ? "bg-background text-blue-600 shadow-xs font-bold ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Inventory Inward Logs (Product In Entries)"
            >
              <PackagePlus className="h-3.5 w-3.5 text-blue-600" />
              <span>In Logs</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── Main Content ─────────────────────────────────────────── */}
      {loading ? (
        <div className="p-16 flex flex-col items-center justify-center text-muted-foreground gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <span className="text-sm">Loading inventory hierarchy...</span>
        </div>
      ) : viewMode === "inward" ? (
        /* ═══════════════════════════════════════════════════════════════ */
        /* VIEW MODE 4: INVENTORY IN LOGS (All Product Inward Entries)    */
        /* ═══════════════════════════════════════════════════════════════ */
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PackagePlus className="h-5 w-5 text-blue-600" />
              <h3 className="font-display text-base font-bold text-foreground">
                Inventory Inward Register (All Inward Product Logs)
              </h3>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 font-bold">
                {filteredInwardLogs.length} Records
              </span>
            </div>
          </div>

          {/* Summary Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl border border-border bg-background card-shadow flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
                <PackagePlus className="h-6 w-6" />
              </div>
              <div>
                <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider block">
                  Total Inward Products
                </span>
                <span className="text-2xl font-bold text-foreground">{allInwardItems.length}</span>
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-border bg-background card-shadow flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0">
                <Boxes className="h-6 w-6" />
              </div>
              <div>
                <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider block">
                  Total Inward Stock Quantity
                </span>
                <span className="text-2xl font-bold text-indigo-600 dark:text-indigo-400">
                  {allInwardItems.reduce((acc, i) => acc + (i.quantity || 0), 0)}
                </span>
              </div>
            </div>

            <div className="p-5 rounded-2xl border border-border bg-background card-shadow flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                <Tag className="h-6 w-6" />
              </div>
              <div>
                <span className="text-xs text-muted-foreground font-medium uppercase tracking-wider block">
                  Inward Stock Valuation
                </span>
                <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                  ₹{allInwardItems.reduce((acc, i) => acc + ((i.quantity || 0) * (i.costPrice || 0)), 0).toLocaleString("en-IN")}
                </span>
              </div>
            </div>
          </div>

          {/* Inward Logs Register Table */}
          <div className="rounded-2xl border border-border bg-background card-shadow overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-secondary/30 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    <th className="p-4">Entry Date & Time</th>
                    <th className="p-4">Product Name & Photo</th>
                    <th className="p-4">Product Code / SKU</th>
                    <th className="p-4">Category</th>
                    <th className="p-4">Created / Edited By</th>
                    <th className="p-4">Quantity In Stock</th>
                    <th className="p-4">Cost Price / Unit</th>
                    <th className="p-4">Location / Warehouse</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-sm">
                  {filteredInwardLogs.length === 0 ? (
                    <tr>
                      <td colSpan="9" className="p-8 text-center text-muted-foreground">
                        No inward inventory product records found.
                      </td>
                    </tr>
                  ) : (
                    filteredInwardLogs.map((item) => (
                      <tr key={item.id} className="hover:bg-secondary/20 transition-colors">
                        <td className="p-4 text-xs text-muted-foreground">
                          <div className="flex items-center gap-1.5 font-medium">
                            <Clock className="h-3.5 w-3.5 text-blue-500" />
                            <span>{fmtDate(item.createdAt || item.purchaseDate)}</span>
                          </div>
                        </td>
                        <td className="p-4 font-semibold text-foreground">
                          <div className="flex items-center gap-3">
                            {(item.photoUrl || item.img || item.url) ? (
                              <img
                                src={resolveImageUrl(item.photoUrl || item.img || item.url)}
                                alt={item.name}
                                loading="lazy"
                                decoding="async"
                                className="w-9 h-9 rounded-lg object-cover border border-border shadow-xs shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0 font-bold border border-blue-500/20">
                                <Package className="h-4 w-4" />
                              </div>
                            )}
                            <div>
                              <div className="font-bold text-foreground">{item.name}</div>
                              {item.companyName && (
                                <div className="text-xs font-normal text-muted-foreground">
                                  Company / Brand: <span className="font-medium text-foreground/80">{item.companyName}</span>
                                </div>
                              )}
                              {item.vendorName && (
                                <div className="text-xs font-normal text-muted-foreground">
                                  Vendor: <span className="font-medium text-foreground/80">{item.vendorName}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-4">
                          {item.code || item.sku ? (
                            <span className="font-mono text-xs px-2 py-0.5 rounded bg-secondary border border-border/60 text-foreground font-semibold">
                              {item.code || item.sku}
                            </span>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </td>
                        <td className="p-4 text-xs font-medium text-muted-foreground">
                          {item.categoryRef ? (
                            <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300 font-semibold">
                              {item.categoryRef.name}
                            </span>
                          ) : item.category ? (
                            <span>{item.category}</span>
                          ) : (
                            <span>Root Item</span>
                          )}
                        </td>
                        <td className="p-4 text-xs">
                          <div className="flex flex-col gap-1.5 items-start">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20 text-xs font-semibold" title="Item Creator">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                              <span className="text-[10px] text-muted-foreground uppercase font-bold">Created:</span>
                              <span>{item.createdByName || "Admin"}</span>
                            </span>
                            {item.updatedByName && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-semibold shadow-2xs" title="Item Editor">
                                <span>✏️</span>
                                <span className="text-[10px] text-amber-700/80 dark:text-amber-300/80 uppercase font-bold">Edited by:</span>
                                <span>{item.updatedByName}</span>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-4">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                            {item.quantity} {item.unit || "Nos"}
                          </span>
                        </td>
                        <td className="p-4 font-semibold text-foreground">
                          {item.costPrice != null ? `₹${Number(item.costPrice).toLocaleString("en-IN")}` : "—"}
                        </td>
                        <td className="p-4 text-xs text-muted-foreground">
                          {item.warehouse || item.location ? (
                            <span>{item.warehouse || item.location}</span>
                          ) : (
                            <span>—</span>
                          )}
                        </td>
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => setMoveModalTarget({ type: "item", data: item })}
                                className="p-1.5 rounded-lg hover:bg-purple-500/10 text-muted-foreground hover:text-purple-600 dark:hover:text-purple-400 transition-colors cursor-pointer"
                                title="Swap / Relocate Item in Hierarchy"
                              >
                                <ArrowRightLeft className="h-4 w-4" />
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setItemToEdit(item);
                                  setItemTargetCategory(item.categoryRef || null);
                                  setIsItemModalOpen(true);
                                }}
                                className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-blue-600 transition-colors"
                                title="Edit Item Specs / Stock"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteItemTarget(item)}
                                className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                                title="Delete Item"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : viewMode === "tree" ? (
        /* ═══════════════════════════════════════════════════════════════ */
        /* VIEW MODE 1: HIERARCHY TREE VIEW (Complete Visual Tree)         */
        /* ═══════════════════════════════════════════════════════════════ */
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FolderTree className="h-5 w-5 text-primary" />
              <h3 className="font-display text-base font-bold text-foreground">
                Inventory Hierarchy Structure
              </h3>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-semibold border border-primary/20">
                {allCategories.length} total categories
              </span>
            </div>
            <span className="text-xs text-muted-foreground">
              Expand branches to see subcategories up to 4 levels
            </span>
          </div>

          {categoryTree.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-secondary/10 p-12 text-center text-muted-foreground text-sm">
              <FolderTree className="h-10 w-10 mx-auto mb-3 opacity-30 text-primary" />
              <p className="font-semibold text-foreground">No Categories Found</p>
              <p className="text-xs text-muted-foreground mt-1">
                Click "+ Add Root Category" above to create your first Level 1 category.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {categoryTree.map((rootNode, rIdx) => (
                <CategoryTreeNode
                  key={rootNode.id ? `${rootNode.id}-${rIdx}` : rIdx}
                  cat={rootNode}
                  level={1}
                  expandedMap={expandedNodes}
                  toggleExpand={toggleExpand}
                  onDrillDown={handleDrillDown}
                  onViewProducts={(cat) => setViewingCategoryProducts(cat)}
                  onAddSubcategory={(parent) => {
                    setCategoryToEdit(null);
                    setModalParentCategory(parent);
                    setIsCategoryModalOpen(true);
                  }}
                  onAddItem={(targetCat) => {
                    setItemToEdit(null);
                    setItemTargetCategory(targetCat);
                    setIsItemModalOpen(true);
                  }}
                  onEdit={(cat) => {
                    setCategoryToEdit(cat);
                    setModalParentCategory(null);
                    setIsCategoryModalOpen(true);
                  }}
                  onDelete={(cat) => setDeleteCatTarget(cat)}
                  onMove={(cat) => setMoveModalTarget({ type: "category", data: cat })}
                  searchTerm={search}
                  canCreate={canCreate}
                  canEdit={canEdit}
                  canDelete={canDelete}
                />
              ))}
            </div>
          )}

          {/* Search / Filter Results inside Tree View */}
          {(search.trim() || levelFilter !== "all") && (
            <div className="mt-6 pt-6 border-t border-border space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Package className="h-5 w-5 text-[#1e3a5f]" />
                  <h4 className="font-display text-sm font-bold text-foreground">
                    Matching Products across Levels ({filteredItems.length})
                  </h4>
                  {levelFilter !== "all" && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider bg-primary/10 text-primary border border-primary/20">
                      Level {levelFilter} Filter
                    </span>
                  )}
                </div>
                {search.trim() && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="text-xs text-muted-foreground hover:text-foreground font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <X className="h-3 w-3" /> Clear Search
                  </button>
                )}
              </div>

              {filteredItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-secondary/10 p-6 text-center text-muted-foreground text-xs">
                  No products matched "{search}".
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {filteredItems.slice(0, 12).map((item, idx) => (
                    <div
                      key={item.id ? `tree-item-${item.id}` : idx}
                      className="rounded-xl border border-border bg-background p-3.5 card-shadow flex flex-col justify-between hover:border-primary/50 transition-all text-xs"
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="w-12 h-12 rounded-lg bg-secondary/40 border border-border shrink-0 overflow-hidden flex items-center justify-center">
                          {(item.photoUrl || item.img || item.url) ? (
                            <img
                              src={resolveImageUrl(item.photoUrl || item.img || item.url)}
                              alt={item.name}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <Package className="h-5 w-5 text-muted-foreground/50" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h5 className="font-bold text-foreground truncate">{item.name}</h5>
                          {(item.code || item.sku) && (
                            <span className="font-mono text-[10px] text-muted-foreground block truncate">
                              {item.code || item.sku}
                            </span>
                          )}
                          <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              ₹{Number(item.costPrice || 0).toLocaleString("en-IN")}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-secondary text-muted-foreground">
                              Qty: {item.quantity} {item.unit || "Nos"}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-border/60 flex items-center justify-between text-[10px]">
                        <span className="text-muted-foreground truncate max-w-[130px]">
                          {item.categoryRef?.name ? `L${item.categoryRef.level || 1}: ${item.categoryRef.name}` : "Root Item"}
                        </span>
                        <button
                          type="button"
                          onClick={() => setViewingProductQuickView(item)}
                          className="p-1 rounded-md border border-primary/30 text-primary hover:bg-primary/10 transition-colors cursor-pointer shrink-0"
                          title="Quick View Details"
                        >
                          <Eye className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Quick Info Bar */}
          <div className="rounded-xl border border-border bg-secondary/30 p-4 text-xs text-muted-foreground flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-foreground">Color Legend:</span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500" /> Level 1 (Root)
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Level 2 (Sub)
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Level 3 (Sub)
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Level 4 (Final)
              </span>
            </div>
            <span>Click "Open" on any category to view its direct items.</span>
          </div>
        </div>
      ) : viewMode === "table" ? (
        /* ═══════════════════════════════════════════════════════════════ */
        /* VIEW MODE 2: TABLE LIST VIEW (Indented Hierarchy Table)        */
        /* ═══════════════════════════════════════════════════════════════ */
        <div className="rounded-2xl border border-border bg-background card-shadow overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-secondary/70 border-b border-border text-xs uppercase font-bold text-muted-foreground">
                <tr>
                  <th className="py-3 px-4">Category Name & Hierarchy Path</th>
                  <th className="py-3 px-4">Level</th>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Subcategories</th>
                  <th className="py-3 px-4">Items</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {flattenedCategories.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted-foreground text-sm">
                      No categories defined yet.
                    </td>
                  </tr>
                ) : (
                  flattenedCategories.map((cat, idx) => {
                    const childCount = cat.children?.length ?? cat._count?.children ?? 0;
                    const itemCount = cat._count?.items ?? cat.items?.length ?? 0;
                    return (
                      <tr key={cat.id ? `${cat.id}-${idx}` : idx} className="hover:bg-secondary/20 transition-colors">
                        <td className="py-3 px-4">
                          <div
                            className="flex items-center gap-2"
                            style={{ paddingLeft: `${(cat.level - 1) * 20}px` }}
                          >
                            <Folder className="h-4 w-4 text-primary shrink-0" />
                            <span
                              onClick={() => handleDrillDown(cat)}
                              className="font-bold text-foreground hover:text-primary cursor-pointer"
                            >
                              {cat.name}
                            </span>
                            <span className="text-xs text-muted-foreground hidden lg:inline">
                              ({cat.fullPath})
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4">{getLevelBadge(cat.level)}</td>
                        <td className="py-3 px-4 font-mono text-xs text-muted-foreground">
                          {cat.code || "—"}
                        </td>
                        <td className="py-3 px-4 font-semibold text-xs">
                          {childCount}
                        </td>
                        <td className="py-3 px-4 font-semibold text-xs">
                          {itemCount}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingCategoryProducts(cat)}
                              className="p-1.5 rounded-lg border border-primary/30 text-primary hover:bg-primary/10 transition-colors"
                              title="View products in this category"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDrillDown(cat)}
                              className="p-1.5 rounded-lg border border-border hover:bg-secondary text-xs text-muted-foreground hover:text-foreground"
                              title="Open folder"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                            {canCreate && cat.level < 4 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCategoryToEdit(null);
                                  setModalParentCategory(cat);
                                  setIsCategoryModalOpen(true);
                                }}
                                className="p-1.5 rounded-lg border border-primary/30 text-primary hover:bg-primary/10 cursor-pointer"
                                title="Add subcategory"
                              >
                                <FolderPlus className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canCreate && (
                              <button
                                type="button"
                                onClick={() => {
                                  setItemToEdit(null);
                                  setItemTargetCategory(cat);
                                  setIsItemModalOpen(true);
                                }}
                                className="p-1.5 rounded-lg border border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/10 cursor-pointer"
                                title="Add item"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => setMoveModalTarget({ type: "category", data: cat })}
                                className="p-1.5 rounded-lg hover:bg-purple-500/10 text-muted-foreground hover:text-purple-600 dark:hover:text-purple-400 transition-colors cursor-pointer"
                                title="Swap / Relocate Category in Hierarchy"
                              >
                                <ArrowRightLeft className="h-4 w-4" />
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCategoryToEdit(cat);
                                  setModalParentCategory(null);
                                  setIsCategoryModalOpen(true);
                                }}
                                className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-blue-600 cursor-pointer"
                                title="Edit"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteCatTarget(cat)}
                                className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ═══════════════════════════════════════════════════════════════ */
        /* VIEW MODE 3: FOLDER CARDS VIEW (Drill-Down for Current Level)  */
        /* ═══════════════════════════════════════════════════════════════ */
        <div className="space-y-8">
          {/* Active Search & Filter Indicator Banner */}
          {(search.trim() || levelFilter !== "all") && (
            <div className="flex items-center justify-between p-3.5 px-4 rounded-2xl bg-primary/5 border border-primary/20 text-xs text-primary font-medium">
              <div className="flex items-center gap-2 flex-wrap">
                <Search className="h-4 w-4 shrink-0" />
                <span>
                  Showing results across all 4 levels: <strong>{filteredItems.length} Products</strong> and <strong>{filteredCategories.length} Categories</strong>
                  {search.trim() ? ` matching "${search}"` : ""}
                  {levelFilter !== "all" ? ` (Level ${levelFilter})` : ""}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setLevelFilter("all");
                }}
                className="px-2.5 py-1 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary font-bold transition-colors cursor-pointer flex items-center gap-1 shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                <span>Reset Search</span>
              </button>
            </div>
          )}

          {/* Subcategories Section */}
          {(canAddSubcategory || search.trim() || levelFilter !== "all") && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Folder className="h-5 w-5 text-primary" />
                  <h3 className="font-display text-base font-bold text-foreground">
                    {search.trim()
                      ? `Categories matching "${search}"`
                      : levelFilter !== "all"
                      ? `Level ${levelFilter} Categories`
                      : currentLevel === 0
                      ? "Categories (Level 1 Root)"
                      : `Subcategories in "${currentCategory.name}" (Level ${currentLevel + 1})`}
                  </h3>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-secondary text-muted-foreground font-semibold">
                    {filteredCategories.length}
                  </span>
                </div>
              </div>

              {filteredCategories.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-secondary/10 p-8 text-center text-muted-foreground text-sm">
                  <Folder className="h-8 w-8 mx-auto mb-2 opacity-30 text-muted-foreground" />
                  <p>
                    {search
                      ? "No categories matching your search query."
                      : currentLevel === 0
                      ? "No root categories defined yet. Click '+ Add Root Category' above."
                      : `No subcategories created under "${currentCategory.name}" yet.`}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {filteredCategories.map((cat, idx) => {
                    const childCount = cat._count?.children ?? cat.children?.length ?? 0;
                    const itemCount = cat._count?.items ?? cat.items?.length ?? 0;
                    const catLevel = cat.level || currentLevel + 1;

                    return (
                      <div
                        key={cat.id ? `${cat.id}-${idx}` : idx}
                        onClick={() => handleDrillDown(cat)}
                        className="group relative rounded-2xl border border-border bg-background p-5 card-shadow transition-all hover:border-primary/50 hover:shadow-md cursor-pointer flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-105 transition-transform">
                              <Folder className="h-5 w-5 fill-primary/20" />
                            </div>
                            {getLevelBadge(catLevel)}
                          </div>

                          <h4 className="font-display text-base font-bold text-foreground group-hover:text-primary transition-colors line-clamp-1">
                            {cat.name}
                          </h4>

                          {cat.code && (
                            <p className="text-xs font-mono text-muted-foreground mt-0.5">
                              {cat.code}
                            </p>
                          )}

                          {cat.description && (
                            <p className="text-xs text-muted-foreground mt-2 line-clamp-2 leading-relaxed">
                              {cat.description}
                            </p>
                          )}
                        </div>

                        <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                          <div className="flex items-center gap-2">
                            <span>{childCount} subs</span>
                            <span>•</span>
                            <span>{itemCount} items</span>
                          </div>

                          <div
                            className="flex items-center gap-1 opacity-80 group-hover:opacity-100"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => setViewingCategoryProducts(cat)}
                              className="p-1 rounded-md hover:bg-primary/10 text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                              title="View Products in Category"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportCategoryExcel(cat)}
                              className="p-1 rounded-md hover:bg-emerald-500/10 text-muted-foreground hover:text-emerald-600 transition-colors cursor-pointer"
                              title="Download Category Excel (CSV)"
                            >
                              <Download className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportCategoryPDF(cat)}
                              className="p-1 rounded-md hover:bg-blue-500/10 text-muted-foreground hover:text-blue-600 transition-colors cursor-pointer"
                              title="Download Category PDF"
                            >
                              <FileText className="h-4 w-4" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => setMoveModalTarget({ type: "category", data: cat })}
                                className="p-1.5 rounded-lg hover:bg-purple-500/10 text-muted-foreground hover:text-purple-600 dark:hover:text-purple-400 transition-colors cursor-pointer"
                                title="Swap / Relocate Category in Hierarchy"
                              >
                                <ArrowRightLeft className="h-4 w-4" />
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCategoryToEdit(cat);
                                  setModalParentCategory(null);
                                  setIsCategoryModalOpen(true);
                                }}
                                className="p-1 rounded-md hover:bg-secondary text-muted-foreground hover:text-blue-600 transition-colors cursor-pointer"
                                title="Edit Category"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteCatTarget(cat)}
                                className="p-1 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                                title="Delete Category"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Items Section at Current Level */}
          <div className="space-y-4 pt-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="h-5 w-5 text-[#1e3a5f]" />
                <h3 className="font-display text-base font-bold text-foreground">
                  {currentCategory
                    ? `Items in "${currentCategory.name}"`
                    : search.trim()
                    ? `Search Results for "${search}"`
                    : levelFilter !== "all"
                    ? `Inventory Items in Level ${levelFilter}`
                    : "Direct Inventory Items (Root Level)"}
                </h3>
                {levelFilter !== "all" && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider bg-primary/10 text-primary border border-primary/20">
                    Level {levelFilter} Filter Active
                  </span>
                )}
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-secondary text-muted-foreground font-semibold">
                  {filteredItems.length}
                </span>
              </div>
            </div>

            {filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-secondary/10 p-10 text-center text-muted-foreground text-sm">
                <Box className="h-8 w-8 mx-auto mb-2 opacity-30 text-muted-foreground" />
                <p>
                  {search
                    ? "No items matching your search query."
                    : "No items added at this level yet. Click '+ Add Item' to create an item with specifications and photo."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {filteredItems.map((item, idx) => {
                  let rawSpecs = item.specifications;
                  if (typeof rawSpecs === "string") {
                    try {
                      rawSpecs = JSON.parse(rawSpecs);
                    } catch {
                      rawSpecs = [];
                    }
                  }
                  const specsArr = Array.isArray(rawSpecs)
                    ? rawSpecs.map((s, idx) => (typeof s === "object" && s !== null ? s : { key: `Spec ${idx + 1}`, value: String(s) }))
                    : rawSpecs && typeof rawSpecs === "object"
                    ? Object.entries(rawSpecs).map(([k, v]) => ({ key: k, value: typeof v === "object" ? JSON.stringify(v) : String(v) }))
                    : [];

                  const exactLoc = getExactLocation(item);

                  return (
                    <div
                      key={item.id ? `${item.id}-${idx}` : idx}
                      className="rounded-2xl border border-border/80 bg-background hover:bg-card card-shadow flex flex-col justify-between hover:border-primary/40 hover:shadow-lg transition-all duration-300 group overflow-hidden"
                    >
                      <div>
                        {/* Photo Thumbnail — Flipkart / E-Commerce Style Hero Image Showcase */}
                        <div className="w-full h-64 sm:h-72 bg-white dark:bg-slate-950/60 border-b border-border/60 overflow-hidden flex items-center justify-center relative p-4 group-hover:bg-slate-50/80 dark:group-hover:bg-slate-900/60 transition-colors">
                          {(item.photoUrl || item.img) ? (
                            <img
                              src={resolveImageUrl(item.photoUrl || item.img)}
                              alt={item.name}
                              className="w-full h-full object-contain mix-blend-multiply dark:mix-blend-normal group-hover:scale-108 transition-transform duration-300 ease-out"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                                if (e.currentTarget.nextSibling) {
                                  e.currentTarget.nextSibling.style.display = "flex";
                                }
                              }}
                            />
                          ) : null}
                          <div
                            className={`flex flex-col items-center text-muted-foreground/40 ${
                              item.photoUrl || item.img ? "hidden" : "flex"
                            }`}
                          >
                            <Package className="h-16 w-16 stroke-[1]" />
                            <span className="text-xs mt-2 font-mono">No Image Available</span>
                          </div>

                          {/* Stock Quantity Badge */}
                          <div className="absolute top-3 right-3 flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-border shadow-xs">
                            <span className={`w-2 h-2 rounded-full ${Number(item.quantity || 0) <= (item.minStock || 5) ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
                            <span className="text-xs font-bold text-foreground">
                              {item.quantity} <span className="text-[10px] font-medium text-muted-foreground">{item.unit || "Nos"}</span>
                            </span>
                          </div>

                          {/* Exact Location Pill overlay on image bottom-left if present */}
                          {exactLoc !== "—" && (
                            <div className="absolute bottom-3 left-3 max-w-[85%] truncate px-2.5 py-1 rounded-lg bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border border-border text-[11px] font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 shadow-xs">
                              <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                              <span className="truncate">{exactLoc}</span>
                            </div>
                          )}
                        </div>

                        {/* Card Content Body */}
                        <div className="p-4 space-y-3">
                          {/* Title & SKU Code */}
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="font-display text-sm font-bold text-foreground break-words group-hover:text-primary transition-colors">
                                {item.name}
                              </h4>
                              <button
                                type="button"
                                onClick={() => openHistoryModal(item)}
                                className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-border bg-secondary/50 px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/10 transition-colors"
                              >
                                <History className="h-3 w-3" />
                                History
                              </button>
                            </div>
                            {(item.code || item.sku) ? (
                              <p className="text-[11px] font-mono text-muted-foreground mt-0.5 break-all">
                                SKU: <span className="font-semibold text-foreground/80">{item.code || item.sku}</span>
                              </p>
                            ) : null}
                          </div>

                          {/* Pricing Row */}
                          <div className="flex items-center justify-between gap-2 bg-secondary/30 px-2.5 py-1.5 rounded-xl border border-border/50">
                            <div className="flex items-baseline gap-1">
                              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                                ₹{Number(item.costPrice || 0).toLocaleString("en-IN")}
                              </span>
                              <span className="text-[10px] text-muted-foreground">/{item.unit || "Nos"}</span>
                            </div>
                            {Number(item.quantity || 0) > 1 && Number(item.costPrice || 0) > 0 && (
                              <span className="text-[10px] font-semibold text-muted-foreground">
                                Total: <strong className="text-foreground">₹{(Number(item.quantity || 0) * Number(item.costPrice || 0)).toLocaleString("en-IN")}</strong>
                              </span>
                            )}
                          </div>

                          {/* Hierarchy Classification Breadcrumbs */}
                          {(() => {
                            const chain = [];
                            let parent = item.categoryRef;
                            while (parent) {
                              chain.unshift({ id: parent.id, name: parent.name, level: parent.level || 1 });
                              parent = parent.parent;
                            }
                            if (chain.length > 0) {
                              return (
                                <div className="p-2 rounded-xl bg-secondary/35 border border-border/70 text-[10px]">
                                  <div className="flex items-center gap-1 text-muted-foreground font-semibold mb-1">
                                    <Layers className="h-3 w-3 text-primary shrink-0" />
                                    <span>Hierarchy Classification:</span>
                                  </div>
                                  <div className="flex items-center gap-1 flex-wrap">
                                    {chain.map((c, cIdx) => (
                                      <div key={c.id || cIdx} className="flex items-center gap-1">
                                        {cIdx > 0 && <span className="text-muted-foreground font-bold">›</span>}
                                        <span
                                          className={`px-1.5 py-0.5 rounded font-medium border text-[10px] ${
                                            c.level === 1
                                              ? "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20"
                                              : c.level === 2
                                              ? "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20"
                                              : c.level === 3
                                              ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20"
                                              : "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20"
                                          }`}
                                        >
                                          L{c.level}: {c.name}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          })()}

                          {/* Specifications Preview (Clean Key-Value Table) */}
                          {specsArr.length > 0 && (
                            <div className="border border-border/60 rounded-xl overflow-hidden bg-secondary/15 max-h-32 overflow-y-auto">
                              <div className="divide-y divide-border/40 text-[11px]">
                                {specsArr.map((sp, sIdx) => (
                                  <div
                                    key={sIdx}
                                    className="grid grid-cols-12 py-1 px-2.5 items-center hover:bg-secondary/30 transition-colors"
                                  >
                                    <span className="col-span-5 font-medium text-muted-foreground truncate">
                                      {sp.key}
                                    </span>
                                    <span className="col-span-7 font-mono font-medium text-foreground truncate pl-1">
                                      {sp.value}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Metadata Tags: Creator & Editor */}
                          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                            <span className="inline-flex items-center gap-1 font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full border border-primary/20 text-[10px]" title="Created by">
                              👤 Created: {item.createdByName || "Admin"}
                            </span>
                            {item.updatedByName && (
                              <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full border border-amber-500/30 text-[10px] shadow-2xs" title="Edited by">
                                ✏️ {item.updatedByName}
                              </span>
                            )}
                            {item.companyName && (
                              <span className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-full border border-indigo-500/20 text-[10px]">
                                🏢 {item.companyName}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Footer Actions */}
                      <div className="px-4 py-2.5 bg-secondary/25 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="text-[10px]">
                          {fmtDate(item.updatedAt || item.createdAt)}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingProductQuickView(item)}
                            className="p-1.5 rounded-lg border border-primary/30 text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                            title="Quick View Details & Hierarchy"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => setMoveModalTarget({ type: "item", data: item })}
                              className="p-1.5 rounded-lg border border-purple-500/30 text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 transition-colors cursor-pointer shadow-xs"
                              title="Swap / Relocate Item in Hierarchy"
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setItemToEdit(item);
                                setItemTargetCategory(currentCategory);
                                setIsItemModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg border border-border/80 hover:bg-secondary text-muted-foreground hover:text-blue-600 transition-colors cursor-pointer"
                              title="Edit Item"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteItemTarget(item)}
                              className="p-1.5 rounded-lg border border-border/80 hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                              title="Delete Item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── Modals ───────────────────────────────────────────────── */}
      {/* View Category Products Modal (Background Viewer Modal) */}
      <CategoryProductsModal
        isOpen={Boolean(viewingCategoryProducts)}
        onClose={() => setViewingCategoryProducts(null)}
        category={viewingCategoryProducts}
        allCategories={allCategories}
        onDrillDown={(cat) => {
          handleDrillDown(cat);
        }}
        onAddItem={canCreate ? (cat) => {
          setItemToEdit(null);
          setItemTargetCategory(cat);
          setIsItemModalOpen(true);
        } : null}
        onEditItem={canEdit ? (item, cat) => {
          setItemToEdit(item);
          setItemTargetCategory(cat);
          setIsItemModalOpen(true);
        } : null}
        onDeleteItem={canDelete ? (item) => {
          setDeleteItemTarget(item);
        } : null}
        onMoveItem={canEdit ? (item) => {
          setMoveModalTarget({ type: "item", data: item });
        } : null}
        refreshTrigger={categoryProductsRefresh}
      />

      <CategoryModal
        isOpen={isCategoryModalOpen}
        onClose={() => {
          setIsCategoryModalOpen(false);
          setModalParentCategory(null);
        }}
        parentCategory={modalParentCategory || currentCategory}
        categoryToEdit={categoryToEdit}
        onSuccess={loadData}
      />

      <ItemCardModal
        isOpen={isItemModalOpen}
        onClose={() => {
          setIsItemModalOpen(false);
          setItemTargetCategory(null);
        }}
        item={itemToEdit}
        categoryId={itemTargetCategory?.id || currentCategory?.id || null}
        categoryName={
          itemTargetCategory
            ? itemTargetCategory.name
            : currentCategory
            ? navPath.map((c) => c.name).join(" > ")
            : "Root Level"
        }
        onSuccess={(savedItem) => {
          loadData();
          if (savedItem && viewingProductQuickView?.id === savedItem.id) {
            setViewingProductQuickView(savedItem);
          }
        }}
      />

      {/* Delete Category Modal */}
      {deleteCatTarget && createPortal(
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeleteCatTarget(null);
          }}
          className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-card border border-border p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-foreground">
                Delete Category
              </h3>
              <button
                type="button"
                onClick={() => setDeleteCatTarget(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-secondary cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground">
              Are you sure you want to delete category{" "}
              <strong className="text-foreground">{deleteCatTarget.name}</strong>?
              Any subcategories or items under it will also be deleted. This cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeleteCatTarget(null)}
                className="px-4 py-2 text-sm font-semibold rounded-xl border border-border hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteCategory}
                disabled={deleting}
                className="px-4 py-2 text-sm font-semibold rounded-xl bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {deleting ? "Deleting..." : "Yes, Delete"}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Item Modal with Level 1 to Level 4 Category Hierarchy & Next Items */}
      {deleteItemTarget && (() => {
        // Build Level 1 to Level 4 hierarchy breadcrumb path for this item
        const itemCatId = deleteItemTarget.categoryId || deleteItemTarget.categoryRef?.id;
        const categoryMap = new Map(allCategories.map((c) => [c.id, c]));
        const hierarchyChain = [];
        let curr = itemCatId ? categoryMap.get(itemCatId) : null;
        while (curr) {
          hierarchyChain.unshift(curr);
          curr = curr.parentId ? categoryMap.get(curr.parentId) : null;
        }

        // Sibling items in the same category or root
        const siblingItems = allInwardItems.filter(
          (i) => i.id !== deleteItemTarget.id && (i.categoryId || null) === (itemCatId || null)
        );

        return createPortal(
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setDeleteItemTarget(null);
            }}
            className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/65 p-3 sm:p-4 backdrop-blur-xs overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl bg-card border border-border p-5 sm:p-6 space-y-4 shadow-2xl my-auto animate-in fade-in zoom-in-95 duration-150"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 border border-rose-500/20">
                    <Trash2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-foreground">
                      Confirm Delete Item
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Permanent deletion warning & hierarchy impact
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteItemTarget(null)}
                  className="rounded-xl p-1.5 text-muted-foreground hover:bg-secondary cursor-pointer"
                  title="Close"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Item Card Details */}
              <div className="bg-secondary/30 rounded-2xl p-3.5 border border-border/70 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">Target Item:</span>
                  <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-background border border-border text-foreground font-bold">
                    {deleteItemTarget.code || deleteItemTarget.sku}
                  </span>
                </div>
                <p className="text-sm font-bold text-foreground">
                  {deleteItemTarget.name}
                </p>
                <div className="flex items-center gap-2 flex-wrap text-[11px] pt-1">
                  <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary font-medium border border-primary/20">
                    👤 Created by: {deleteItemTarget.createdByName || "Admin"}
                  </span>
                  {deleteItemTarget.updatedByName && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 font-medium border border-amber-500/20">
                      ✏️ Edited by: {deleteItemTarget.updatedByName}
                    </span>
                  )}
                  {deleteItemTarget.companyName && (
                    <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-medium border border-indigo-500/20">
                      🏢 {deleteItemTarget.companyName}
                    </span>
                  )}
                  {deleteItemTarget.vendorName && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 font-medium border border-amber-500/20">
                      👤 {deleteItemTarget.vendorName}
                    </span>
                  )}
                </div>
              </div>

              {/* Category Hierarchy (Level 1 to Level 4) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-primary" />
                    Category Hierarchy (Level 1 to Level 4):
                  </span>
                  <span className="text-[10px] text-muted-foreground font-semibold">
                    {hierarchyChain.length === 0 ? "Root Level" : `${hierarchyChain.length} Level(s)`}
                  </span>
                </div>

                <div className="bg-background rounded-xl border border-border/70 p-3 space-y-1.5 text-xs">
                  {hierarchyChain.length === 0 ? (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                      <span className="font-semibold text-foreground">Root Level (Direct Item)</span>
                      <span className="text-[10px] text-muted-foreground font-mono">(No parent category)</span>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {hierarchyChain.map((cat, idx) => {
                        const lvl = cat.level || idx + 1;
                        const colors = {
                          1: "text-blue-600 bg-blue-500/10 border-blue-500/20",
                          2: "text-indigo-600 bg-indigo-500/10 border-indigo-500/20",
                          3: "text-amber-600 bg-amber-500/10 border-amber-500/20",
                          4: "text-rose-600 bg-rose-500/10 border-rose-500/20",
                        };
                        return (
                          <div key={cat.id || idx} className="flex items-center gap-2 flex-wrap">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${colors[lvl] || colors[1]}`}>
                              Level {lvl}
                            </span>
                            <span className="font-semibold text-foreground">
                              {cat.name}
                            </span>
                            {cat.code && (
                              <span className="text-[10px] font-mono text-muted-foreground">
                                ({cat.code})
                              </span>
                            )}
                            {idx < hierarchyChain.length - 1 && (
                              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Sibling Items in Hierarchy */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Package className="h-3.5 w-3.5 text-emerald-600" />
                    Other Items in this Category ({siblingItems.length}):
                  </span>
                </div>

                <div className="bg-secondary/20 rounded-xl border border-border/70 p-2.5 max-h-28 overflow-y-auto space-y-1 text-xs">
                  {siblingItems.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground italic py-1 text-center">
                      No other items found at this category level.
                    </p>
                  ) : (
                    siblingItems.slice(0, 8).map((sib, sIdx) => (
                      <div
                        key={sib.id || sIdx}
                        className="flex items-center justify-between px-2 py-1 rounded-lg bg-background border border-border/50 text-[11px]"
                      >
                        <span className="font-medium text-foreground truncate max-w-[240px]">
                          {sib.name}
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                          {sib.code || sib.sku || `Qty: ${sib.quantity || 0}`}
                        </span>
                      </div>
                    ))
                  )}
                  {siblingItems.length > 8 && (
                    <p className="text-[10px] text-muted-foreground text-center pt-1 font-medium">
                      + {siblingItems.length - 8} more item(s) remain in this category
                    </p>
                  )}
                </div>
              </div>

              {/* Confirmation question */}
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-700 dark:text-rose-300 font-medium">
                Are you sure you want to permanently delete this item? This action cannot be undone.
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-border/60">
                <button
                  type="button"
                  onClick={() => setDeleteItemTarget(null)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-border hover:bg-secondary cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteItem}
                  disabled={deleting}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer transition-all shadow-md flex items-center gap-1.5"
                >
                  {deleting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Deleting...
                    </>
                  ) : (
                    "Yes, Delete Item"
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* Product Quick View Modal */}
      <ProductQuickViewModal
        isOpen={Boolean(viewingProductQuickView)}
        onClose={() => setViewingProductQuickView(null)}
        item={viewingProductQuickView}
        onEdit={canEdit ? (item) => {
          setItemToEdit(item);
          setItemTargetCategory(item.categoryRef || currentCategory);
          setIsItemModalOpen(true);
        } : null}
        onMove={canEdit ? (item) => {
          setMoveModalTarget({ type: "item", data: item });
        } : null}
      />

      {/* Move / Swap Location Hierarchy Modal */}
      {moveModalTarget && (
        <MoveHierarchyModal
          isOpen={Boolean(moveModalTarget)}
          onClose={() => setMoveModalTarget(null)}
          type={moveModalTarget.type}
          target={moveModalTarget.data}
          allCategories={allCategories}
          onSuccess={() => {
            setMoveModalTarget(null);
            loadData();
            setCategoryProductsRefresh((k) => k + 1);
          }}
        />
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
};

export default InventoryInView;

