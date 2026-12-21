import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  FolderKanban,
  ShoppingBag,
  ChevronRight,
  Briefcase,
  PackageMinus,
} from "lucide-react";

const subModules = [
  {
    id: "projects",
    title: "Projects",
    subtitle: "Office & Engineering Team",
    path: "/admin/projects",
    description:
      "Manage manufacturing, automation line builds, and site project allocations for the office team.",
    icon: FolderKanban,
    accent: "text-blue-600 bg-blue-500/10 border-blue-500/20",
    badge: "Office / Production",
  },
  {
    id: "sales-product",
    title: "Sales Product",
    subtitle: "Marketing & Field Sales Team",
    path: "/admin/sales-product",
    description:
      "Track market product sales, customer leads, quotations, quantities sold, and dispatch status.",
    icon: ShoppingBag,
    accent: "text-emerald-600 bg-emerald-500/10 border-emerald-500/20",
    badge: "Marketing / Sales",
  },
  {
    id: "inventory-out-logs",
    title: "Stock Issue & Return",
    subtitle: "Issued & Returned Items",
    path: "/admin/inventory-out-logs",
    description:
      "View all items issued, dispatched, and returned from the Inventory Out module, including recipient, quantity, date, and notes.",
    icon: PackageMinus,
    accent: "text-rose-600 bg-rose-500/10 border-rose-500/20",
    badge: "Issue & Return",
  },
];

const BusinessOperationsHub = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const basePath = location.pathname.startsWith("/employee") ? "/employee" : "/admin";

  return (
    <div className="space-y-6 max-w-6xl mx-auto animate-in fade-in duration-300">
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={() => navigate(basePath)}
          className="p-2.5 rounded-xl border border-border bg-background hover:bg-secondary text-muted-foreground hover:text-foreground transition-all shrink-0 cursor-pointer shadow-xs"
          aria-label="Back to Dashboard"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
            <Briefcase className="h-6 w-6 text-primary" />
            Business Operations
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Select a module for Office Projects or Marketing Sales Product tracking.
          </p>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-6">
        {subModules.map((mod) => {
          const Icon = mod.icon;
          const targetPath = mod.path.replace(/^\/admin/, basePath);
          return (
            <Link
              key={mod.id}
              to={targetPath}
              className="group flex flex-col justify-between p-6 rounded-2xl border border-border bg-card hover:border-primary/40 hover:shadow-md transition-all duration-200"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className={`p-3.5 rounded-xl border ${mod.accent}`}>
                    <Icon className="h-6 w-6" />
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-medium bg-muted text-muted-foreground">
                    {mod.badge}
                  </span>
                </div>

                <div>
                  <h2 className="font-semibold text-lg text-foreground group-hover:text-primary transition-colors">
                    {mod.title}
                  </h2>
                  <p className="text-xs font-medium text-muted-foreground mt-0.5">
                    {mod.subtitle}
                  </p>
                  <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                    {mod.description}
                  </p>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-border/60 flex items-center justify-between text-xs font-semibold text-muted-foreground group-hover:text-primary transition-colors">
                <span>Open {mod.title}</span>
                <ChevronRight className="h-4 w-4 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
};

export default BusinessOperationsHub;
