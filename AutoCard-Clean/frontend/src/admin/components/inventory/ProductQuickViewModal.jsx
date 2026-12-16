import { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  X, Package, Tag, Layers, MapPin, IndianRupee, ShieldAlert,
  Calendar, Clock, ZoomIn, ZoomOut, RotateCw, User, ExternalLink,
  Edit3, Boxes, ArrowRightLeft, Eye, CheckCircle2, ChevronRight, History, Loader2
} from "lucide-react";
import { apiGet } from "../../../lib/api.js";

export const resolveImageUrl = (url) => {
  if (!url) return "";
  if (url.startsWith("data:") || url.startsWith("blob:")) return url;
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  
  // Use relative path directly when running on production web domain or when VITE_API_URL is empty
  const envUrl = import.meta.env.VITE_API_URL;
  let baseUrl = "";
  if (envUrl) {
    baseUrl = envUrl;
  } else if (typeof window !== "undefined") {
    if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
      baseUrl = "http://localhost:4000";
    } else {
      baseUrl = window.location.origin;
    }
  }
  
  const cleanPath = url.startsWith("/") ? url : `/${url}`;
  return `${baseUrl}${cleanPath}`;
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

export default function ProductQuickViewModal({
  isOpen,
  onClose,
  item,
  onEdit,
  onMove,
}) {
  const [imageError, setImageError] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [lightboxZoom, setLightboxZoom] = useState(1);
  const [lightboxRotation, setLightboxRotation] = useState(0);
  const [showHistory, setShowHistory] = useState(false);
  const [historyRows, setHistoryRows] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const handleOpenHistory = async () => {
    if (!item?.id) return;
    setShowHistory(true);
    setHistoryRows([]);
    setHistoryLoading(true);
    try {
      const res = await apiGet(`/inventory/items/${item.id}/history`);
      setHistoryRows(Array.isArray(res?.history) ? res.history : []);
    } catch {
      setHistoryRows([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  if (!isOpen || !item) return null;

  // Safe parsing for specifications (handles array, object, JSON string)
  let specsArr = [];
  try {
    let rawSpecs = item.specifications;
    if (typeof rawSpecs === "string") {
      try {
        rawSpecs = JSON.parse(rawSpecs);
      } catch (_) {}
    }
    if (Array.isArray(rawSpecs)) {
      specsArr = rawSpecs.filter((s) => s && (s.key || s.value));
    } else if (rawSpecs && typeof rawSpecs === "object") {
      specsArr = Object.entries(rawSpecs).map(([k, v]) => ({ key: k, value: v }));
    }
  } catch (_) {
    specsArr = [];
  }

  const qty = Number(item.quantity || 0);
  const minStock = Number(item.minStock || 5);
  const cost = Number(item.costPrice || 0);
  const totalValuation = qty * cost;
  const isLowStock = qty <= minStock;
  const photoSrc = resolveImageUrl(item.photoUrl || item.img || item.url);

  // Resolve category hierarchy chain
  const categoryChain = [];
  let currCat = item.categoryRef;
  let catDepth = 0;
  while (currCat && catDepth < 6) {
    categoryChain.unshift({
      id: currCat.id,
      name: currCat.name,
      code: currCat.code,
      level: currCat.level || 1,
    });
    currCat = currCat.parent;
    catDepth++;
  }

  return createPortal(
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-3xl bg-card border border-border/80 shadow-2xl overflow-hidden my-auto flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200"
      >
        {/* Header Bar */}
        <div className="bg-gradient-to-r from-[#142848] via-[#1e3a5f] to-[#254673] px-6 py-4 text-white flex items-center justify-between shadow-sm relative overflow-hidden">
          <div className="flex items-center gap-3 relative z-10">
            <div className="w-10 h-10 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 flex items-center justify-center text-white">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold text-white tracking-tight">
                  Product Details & Photo View
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/15 text-white/90 border border-white/20">
                  SKU Inspection
                </span>
              </div>
              <p className="text-xs text-white/70">
                Full visual catalog view and specifications
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 relative z-10">
            {onMove && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onMove(item);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-500/25 hover:bg-purple-500/40 text-white text-xs font-semibold transition-colors cursor-pointer border border-purple-400/30"
                title="Swap / Relocate Item in Hierarchy"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>Move Location</span>
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(item);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors cursor-pointer border border-white/20"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Edit Product</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/15 transition-all cursor-pointer"
              title="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Main Photo & Identification Card */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            {/* Photo Box (Col 5) */}
            <div className="md:col-span-5 flex flex-col items-center">
              <div
                onClick={() => {
                  if (photoSrc && !imageError) {
                    setIsLightboxOpen(true);
                  }
                }}
                className={`w-full rounded-2xl bg-secondary/30 border border-border/80 overflow-hidden flex items-center justify-center relative group transition-all cursor-pointer ${
                  isZoomed ? "h-72" : "h-60"
                }`}
              >
                {photoSrc && !imageError ? (
                  <>
                    <img
                      src={photoSrc}
                      alt={item.name}
                      onError={() => setImageError(true)}
                      className={`w-full h-full object-contain p-2 transition-transform duration-300 ${
                        isZoomed ? "scale-125" : "group-hover:scale-105"
                      }`}
                    />
                    <div className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-black/70 text-white text-[11px] font-medium flex items-center gap-1.5 backdrop-blur-xs opacity-80 group-hover:opacity-100 transition-opacity">
                      <Eye className="h-3.5 w-3.5" />
                      <span>View Image</span>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center text-muted-foreground/60 p-6 text-center">
                    <Package className="h-16 w-16 stroke-[1.2] mb-2" />
                    <span className="text-xs font-semibold">No Image Available</span>
                    <span className="text-[10px] text-muted-foreground mt-0.5">
                      Photo has not been uploaded yet
                    </span>
                  </div>
                )}
              </div>

              {photoSrc && !imageError && (
                <div className="mt-2.5 flex items-center gap-2 w-full">
                  <button
                    type="button"
                    onClick={() => setIsLightboxOpen(true)}
                    className="flex-1 py-1.5 px-3 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>View Image</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsZoomed(!isZoomed)}
                    className="py-1.5 px-2.5 rounded-xl bg-secondary hover:bg-secondary/80 text-muted-foreground hover:text-foreground border border-border text-xs font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer"
                    title={isZoomed ? "Shrink" : "Zoom in"}
                  >
                    {isZoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleOpenHistory}
                className="mt-2 w-full py-1.5 px-3 rounded-xl bg-violet-500/10 hover:bg-violet-500/20 text-violet-700 dark:text-violet-300 border border-violet-500/25 text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-all cursor-pointer"
              >
                <History className="h-3.5 w-3.5" />
                <span>View History</span>
              </button>
            </div>

            {/* Identification & Meta Details (Col 7) */}
            <div className="md:col-span-7 space-y-3.5">
              <div>
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                      qty === 0
                        ? "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30"
                        : isLowStock
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30"
                        : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                    }`}
                  >
                    {qty === 0 ? "Out of Stock" : isLowStock ? "Low Stock Alert" : "In Stock"}
                  </span>
                  
                  {/* Hierarchy Visual Diagram matching Level 1 -> Level 2 -> Level 3 -> Level 4 */}
                  {categoryChain.length > 0 ? (
                    <div className="w-full my-2 p-3 rounded-2xl bg-secondary/30 border border-primary/20">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-foreground mb-2">
                        <Layers className="h-3.5 w-3.5 text-primary" />
                        <span>Category Hierarchy Structure (Level 1 to Level 4)</span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap py-1">
                        {categoryChain.map((node, cIdx) => {
                          const lvl = node.level || cIdx + 1;
                          const styles = {
                            1: "border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 ring-blue-500/20",
                            2: "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 ring-indigo-500/20",
                            3: "border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 ring-amber-500/20",
                            4: "border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 ring-rose-500/20",
                          };
                          return (
                            <div key={node.id || cIdx} className="flex items-center gap-1.5 shrink-0">
                              {cIdx > 0 && (
                                <div className="flex flex-col items-center justify-center text-muted-foreground/60 px-0.5">
                                  <span className="text-xs font-bold leading-none">→</span>
                                </div>
                              )}
                              <div
                                className={`flex flex-col items-center justify-center px-3 py-1.5 rounded-xl border-2 shadow-xs transition-all ${
                                  styles[lvl] || styles[1]
                                }`}
                              >
                                <span className="text-[9px] uppercase tracking-wider font-extrabold opacity-75">
                                  Level {lvl}
                                </span>
                                <span className="text-xs font-bold text-center whitespace-normal break-words">
                                  {node.name}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : item.category ? (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-secondary text-foreground border border-border">
                      {item.category}
                    </span>
                  ) : (
                    <div className="w-full my-1.5 p-2 rounded-xl bg-secondary/20 border border-border text-[11px] text-muted-foreground italic flex items-center gap-1">
                      <Layers className="h-3 w-3" />
                      <span>Direct Root Level Item</span>
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-2xl border border-border bg-secondary/20 space-y-2">
                  <h3 className="font-display text-xl font-extrabold text-black dark:text-white leading-tight">
                    {item.name}
                  </h3>
                  {(item.code || item.sku) && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-violet-500/20 bg-violet-500/10 text-xs font-mono font-bold text-violet-700 dark:text-violet-300">
                      <Tag className="h-3.5 w-3.5" />
                      <span>SKU: {item.code || item.sku}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Stock & Valuation Summary (Unified 3-Column Card) */}
              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-2xl bg-secondary/25 border border-border">
                <div className="text-center sm:text-left">
                  <span className="text-[10px] text-muted-foreground font-bold block uppercase tracking-wider">
                    Current Stock
                  </span>
                  <span className="text-base font-extrabold text-black dark:text-white mt-0.5 block">
                    {qty} {item.unit || "Nos"}
                  </span>
                </div>
                <div className="text-center sm:text-left border-l border-border/60 pl-3">
                  <span className="text-[10px] text-muted-foreground font-bold block uppercase tracking-wider">
                    Price / {item.unit || "Nos"}
                  </span>
                  <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 block">
                    ₹{cost.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="text-center sm:text-left border-l border-border/60 pl-3">
                  <span className="text-[10px] text-muted-foreground font-bold block uppercase tracking-wider">
                    Total Value
                  </span>
                  <span className="text-base font-extrabold text-black dark:text-white mt-0.5 block">
                    ₹{totalValuation.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              {/* Timestamps */}
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground px-1">
                <Clock className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                <span>Updated {fmtDate(item.updatedAt || item.createdAt)}</span>
              </div>
            </div>
          </div>

          {/* Technical Specifications Section */}
          {specsArr.length > 0 && (
            <div className="bg-background rounded-2xl border border-border/80 p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" />
                  <h4 className="font-display text-sm font-bold text-foreground">
                    Technical Specifications
                  </h4>
                </div>
                <span className="text-[11px] text-muted-foreground font-medium">
                  {specsArr.length} parameter{specsArr.length === 1 ? "" : "s"} defined
                </span>
              </div>

              <div className="rounded-xl border border-border/60 overflow-hidden divide-y divide-border/40 text-xs">
                {specsArr.map((sp, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 py-2 px-3 hover:bg-secondary/20 transition-colors"
                  >
                    <span className="col-span-5 font-semibold text-muted-foreground">
                      {sp.key}
                    </span>
                    <span className="col-span-7 font-mono font-medium text-foreground">
                      {String(sp.value || "—")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 px-6 border-t border-border bg-secondary/15 flex items-center justify-end text-xs text-muted-foreground">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-secondary hover:bg-secondary/80 text-foreground font-semibold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {showHistory && (
        <div
          onClick={() => setShowHistory(false)}
          className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-2xl border border-border bg-background shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-border bg-secondary/20">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                  <History className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-foreground">
                    Item Stock History — {item.name}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Current Stock: {item.quantity ?? 0} {item.unit || "Nos"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                className="rounded-lg p-2 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 max-h-[65vh] overflow-y-auto">
              {historyLoading ? (
                <div className="flex items-center justify-center py-10 text-sm text-muted-foreground gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Loading stock history...
                </div>
              ) : historyRows.length === 0 ? (
                <div className="text-center py-10 text-sm text-muted-foreground">
                  No stock history recorded yet for this item.
                </div>
              ) : (
                <div className="overflow-auto max-h-[340px] rounded-xl border border-border">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 z-10 bg-secondary/95 text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border">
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
                        <tr key={row.id || idx} className="even:bg-secondary/15 hover:bg-primary/5">
                          <td className="px-4 py-3 text-muted-foreground tabular-nums">{idx + 1}</td>
                          <td className="px-4 py-3 text-foreground whitespace-nowrap">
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
                            {row.previousStock} {item.unit || "Nos"}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${
                                row.action === "IN"
                                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                  : "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {row.action === "IN" ? `+${row.newStock}` : `-${row.newStock}`} {item.unit || "Nos"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-bold text-foreground">
                            {row.totalStock} {item.unit || "Nos"}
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

      {/* Full Screen Lightbox Modal when clicking "View Image" */}
      {isLightboxOpen && (
        <div
          onClick={() => {
            setIsLightboxOpen(false);
            setLightboxZoom(1);
            setLightboxRotation(0);
          }}
          className="fixed inset-0 z-[100000] flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md animate-in fade-in duration-200"
        >
          {/* Lightbox Controls Toolbar */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute top-4 right-4 flex items-center gap-2 bg-neutral-900/80 border border-neutral-700/80 rounded-2xl px-3 py-1.5 backdrop-blur-md shadow-xl z-20"
          >
            <button
              type="button"
              onClick={() => setLightboxZoom((prev) => Math.min(prev + 0.25, 3))}
              className="p-1.5 rounded-lg text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setLightboxZoom((prev) => Math.max(prev - 0.25, 0.5))}
              className="p-1.5 rounded-lg text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setLightboxRotation((prev) => (prev + 90) % 360)}
              className="p-1.5 rounded-lg text-neutral-300 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
              title="Rotate"
            >
              <RotateCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setLightboxZoom(1);
                setLightboxRotation(0);
              }}
              className="px-2 py-1 text-xs text-neutral-300 hover:text-white hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer font-mono"
              title="Reset Zoom & Rotation"
            >
              Reset
            </button>
            <div className="w-px h-4 bg-neutral-700 my-auto" />
            <button
              type="button"
              onClick={() => {
                setIsLightboxOpen(false);
                setLightboxZoom(1);
                setLightboxRotation(0);
              }}
              className="p-1.5 rounded-lg text-neutral-300 hover:text-rose-400 hover:bg-neutral-800 transition-colors cursor-pointer"
              title="Close Preview"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Lightbox Image Preview Container */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-[90vw] max-h-[85vh] flex items-center justify-center overflow-hidden"
          >
            <img
              src={photoSrc}
              alt={item.name}
              style={{
                transform: `scale(${lightboxZoom}) rotate(${lightboxRotation}deg)`,
                transition: "transform 0.2s ease-out",
              }}
              className="max-w-full max-h-[82vh] object-contain rounded-xl shadow-2xl select-none"
            />
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
