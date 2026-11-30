import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ShoppingBag, Loader2, Package, Plus } from "lucide-react";
import { apiGet } from "../../lib/api.js";
import { toast } from "sonner";
import CustomerBackButton from "../components/CustomerBackButton.jsx";

const MyOrders = () => {
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState([]);

  useEffect(() => {
    setLoading(true);
    apiGet("/customers/me/requests")
      .then((data) => {
        const list = Array.isArray(data) ? data : data.requests || [];
        const orderList = list.filter(
          (r) =>
            String(r.subject || r.title || "").toLowerCase().includes("order") ||
            String(r.type || "").toLowerCase() === "order"
        );
        setOrders(orderList);
      })
      .catch((err) => {
        console.error("Failed to load orders:", err);
        toast.error(err.message || "Failed to load your orders.");
      })
      .finally(() => setLoading(false));
  }, []);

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
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <CustomerBackButton />
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
            <ShoppingBag className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold">My Orders</h1>
            <p className="text-sm text-muted-foreground">
              Track your product orders placed from the catalog
            </p>
          </div>
        </div>

        <Link
          to="/customer/catalog"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity w-fit"
        >
          <Plus className="h-4 w-4" />
          <span>New Order</span>
        </Link>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center space-y-3">
          <Package className="h-10 w-10 text-muted-foreground mx-auto opacity-60" />
          <p className="text-sm font-medium text-foreground">No orders placed yet</p>
          <p className="text-xs text-muted-foreground">
            Browse the Product Catalog to add items to your cart and submit an order.
          </p>
          <Link
            to="/customer/catalog"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            Browse Catalog
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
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
                    Placed on{" "}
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

export default MyOrders;
