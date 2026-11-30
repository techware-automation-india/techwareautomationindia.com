import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ShoppingBag, Search, Loader2, Package } from "lucide-react";
import { apiGet } from "../../lib/api.js";
import { toast } from "sonner";

const CustomerOrders = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState("");

  useEffect(() => {
    setLoading(true);
    apiGet("/customers/tickets")
      .then((data) => {
        const list = Array.isArray(data) ? data : data.tickets || data.requests || [];
        const orderList = list.filter(
          (r) =>
            String(r.subject || r.title || "").toLowerCase().includes("order") ||
            String(r.type || "").toLowerCase() === "order"
        );
        setOrders(orderList);
      })
      .catch((err) => {
        console.error("Failed to load customer orders:", err);
        toast.error(err.message || "Failed to load customer orders.");
      })
      .finally(() => setLoading(false));
  }, []);

  const filtered = orders.filter((o) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      String(o.subject || o.title || "").toLowerCase().includes(q) ||
      String(o.description || "").toLowerCase().includes(q) ||
      String(o.customer?.fullName || o.customerName || "").toLowerCase().includes(q) ||
      String(o.customer?.companyName || o.companyName || "").toLowerCase().includes(q)
    );
  });

  const getStatusStyle = (status) => {
    const map = {
      PENDING: "bg-amber-500/10 text-amber-600 border-amber-500/20",
      IN_PROGRESS: "bg-blue-500/10 text-blue-600 border-blue-500/20",
      COMPLETED: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
      RESOLVED: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
      REJECTED: "bg-rose-500/10 text-rose-600 border-rose-500/20",
    };
    return map[status] || "bg-muted text-muted-foreground border-border";
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => navigate("/admin/customer-hub")}
            className="p-2.5 rounded-xl border border-border bg-background hover:bg-secondary text-muted-foreground hover:text-foreground transition-all shrink-0 cursor-pointer shadow-xs"
            aria-label="Back to Customer Hub"
            title="Back to Customer Hub"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
              <ShoppingBag className="h-6 w-6 text-primary" />
              Customer Orders
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              View all product orders placed by customers from the Customer Portal.
            </p>
          </div>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer or order..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center space-y-2">
          <Package className="h-10 w-10 text-muted-foreground mx-auto opacity-60" />
          <p className="text-sm font-medium text-foreground">No customer orders found</p>
          <p className="text-xs text-muted-foreground">
            Orders placed by customers in the Product Catalog will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((order) => (
            <div
              key={order.id}
              className="rounded-2xl border border-border bg-card p-5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-base text-foreground">
                    {order.subject || order.title || "Product Order"}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Customer:{" "}
                    <span className="font-medium text-foreground">
                      {order.customer?.fullName || order.customerName || "Customer"}
                    </span>
                    {order.customer?.companyName || order.companyName
                      ? ` (${order.customer?.companyName || order.companyName})`
                      : ""}
                    {" • "}
                    {order.createdAt
                      ? new Date(order.createdAt).toLocaleString()
                      : "Recently"}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${getStatusStyle(
                    order.status
                  )}`}
                >
                  {order.status || "PENDING"}
                </span>
              </div>
              {order.description && (
                <p className="text-xs text-muted-foreground whitespace-pre-line bg-secondary/40 rounded-xl p-3 border border-border/60">
                  {order.description}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default CustomerOrders;
