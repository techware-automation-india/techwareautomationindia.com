import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  FolderKanban,
  FileText,
  CheckCircle2,
  Clock,
  IndianRupee,
  ArrowRight,
  Plus,
  Wrench,
  UserCircle,
  LifeBuoy,
  Loader2,
} from "lucide-react";
import { apiGet } from "../../lib/api.js";
import { customerModules } from "../modules.js";
import { toast } from "sonner";

const Overview = () => {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    activeProjects: 0,
    pendingRequests: 0,
    completedProjects: 0,
    outstandingInvoices: 0,
  });
  const [recentProjects, setRecentProjects] = useState([]);
  const [recentRequests, setRecentRequests] = useState([]);

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    setLoading(true);
    try {
      const data = await apiGet("/customers/me/dashboard");
      setStats({
        activeProjects: data.stats?.activeProjects || 0,
        pendingRequests: data.stats?.pendingRequests || 0,
        completedProjects: data.stats?.completedProjects || 0,
        outstandingInvoices: data.stats?.outstandingInvoices || 0,
      });
      setRecentProjects(data.recentProjects || []);
      setRecentRequests(data.recentRequests || []);
    } catch (err) {
      console.error("Failed to load dashboard:", err);
      toast.error(err.message || "Failed to load dashboard data.");
    } finally {
      setLoading(false);
    }
  };

  const getStatusStyle = (status) => {
    const map = {
      IN_PROGRESS: "bg-blue-500/10 text-blue-600 border-blue-500/20",
      COMPLETED: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
      PLANNING: "bg-amber-500/10 text-amber-600 border-amber-500/20",
      ON_HOLD: "bg-slate-500/10 text-slate-600 border-slate-500/20",
      PENDING: "bg-amber-500/10 text-amber-600 border-amber-500/20",
      RESOLVED: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
    };
    return map[status] || "bg-muted text-muted-foreground border-border";
  };

  const statCards = [
    {
      label: "Active Projects",
      value: stats.activeProjects,
      icon: FolderKanban,
      accent: "text-blue-600 bg-blue-500/10",
      link: "/customer/projects",
    },
    {
      label: "Pending Requests",
      value: stats.pendingRequests,
      icon: Clock,
      accent: "text-amber-600 bg-amber-500/10",
      link: "/customer/requests",
    },
    {
      label: "Completed Projects",
      value: stats.completedProjects,
      icon: CheckCircle2,
      accent: "text-emerald-600 bg-emerald-500/10",
      link: "/customer/projects",
    },
    {
      label: "Outstanding Invoices",
      value: `₹${Number(stats.outstandingInvoices || 0).toLocaleString("en-IN")}`,
      icon: IndianRupee,
      accent: "text-rose-600 bg-rose-500/10",
      link: "/customer/documents",
    },
  ];

  const quickLinks = [
    {
      title: "Technical Documents",
      desc: "Manuals, CAD & AMC files",
      icon: FileText,
      to: "/customer/documents",
      accent: "text-amber-600 bg-amber-500/10",
    },
    {
      title: "Support Desk",
      desc: "Raise or track tickets",
      icon: LifeBuoy,
      to: "/customer/support",
      accent: "text-rose-600 bg-rose-500/10",
    },
    {
      title: "My Profile",
      desc: "Plant & contact details",
      icon: UserCircle,
      to: "/customer/profile",
      accent: "text-blue-600 bg-blue-500/10",
    },
  ];

  return (
    <div className="relative space-y-6 max-w-7xl mx-auto animate-in fade-in duration-300">
      {/* Transparent Company Logo Watermark */}
      <div className="pointer-events-none select-none fixed inset-0 flex items-center justify-center z-0 overflow-hidden">
        <img
          src="/techwareLogo.svg"
          alt=""
          aria-hidden="true"
          className="w-[420px] h-[420px] object-contain opacity-[0.06]"
        />
      </div>

      {/* Header */}
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl lg:text-3xl font-bold tracking-tight text-foreground">
            Customer Portal
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Track your automation projects, service requests, and technical documents.
          </p>
        </div>
      </div>

      {/* All Portal Modules */}
      <div className="relative z-10 space-y-4">
        <h2 className="font-semibold text-base text-foreground">All Modules</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {customerModules
            .filter((mod) => mod.key !== "overview")
            .map((mod) => {
              const Icon = mod.icon;
              return (
                <Link
                  key={mod.key}
                  to={mod.path}
                  className="group p-6 min-h-[120px] rounded-2xl border border-border bg-card hover:border-primary/40 hover:shadow-sm transition-all flex items-center gap-4"
                >
                  <div className="p-3.5 rounded-xl bg-primary/10 text-primary shrink-0">
                    <Icon className="h-6 w-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-base group-hover:text-primary transition-colors">
                      {mod.label}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                      {mod.description}
                    </p>
                  </div>
                  <ArrowRight className="h-4.5 w-4.5 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" />
                </Link>
              );
            })}
        </div>
      </div>
    </div>
  );
};

export default Overview;
