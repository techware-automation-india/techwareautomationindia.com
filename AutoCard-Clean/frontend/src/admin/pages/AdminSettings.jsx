import { useEffect, useState } from "react";
import { Settings, Mail, Plus, X, Bell, Save, Loader2, ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { apiGet, apiPut } from "../../lib/api.js";
import { toast } from "sonner";

const AdminSettings = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [adminEmails, setAdminEmails] = useState([]);
  const [employeeEmails, setEmployeeEmails] = useState([]);
  const [adminInput, setAdminInput] = useState("");
  const [empInput, setEmpInput] = useState("");

  const [notifyOutOfStock, setNotifyOutOfStock] = useState(true);
  const [notifyLowStock, setNotifyLowStock] = useState(true);
  const [notifyShortageOrder, setNotifyShortageOrder] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiGet("/inventory/alert-settings")
      .then((data) => {
        const s = data.settings || {};
        setAdminEmails(s.adminEmails || []);
        setEmployeeEmails(s.employeeEmails || []);
        setNotifyOutOfStock(s.notifyOutOfStock ?? true);
        setNotifyLowStock(s.notifyLowStock ?? true);
        setNotifyShortageOrder(s.notifyShortageOrder ?? true);
      })
      .catch((err) => {
        console.error(err);
        toast.error(err.message || "Failed to load settings.");
      })
      .finally(() => setLoading(false));
  }, []);

  const isValidEmail = (val) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);

  const addEmail = (type) => {
    const raw = type === "admin" ? adminInput : empInput;
    const parts = raw
      .split(/[,;\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (parts.length === 0) return;
    const invalid = parts.filter((e) => !isValidEmail(e));
    if (invalid.length > 0) {
      toast.error(`Invalid email: ${invalid[0]}`);
      return;
    }
    if (type === "admin") {
      setAdminEmails((p) => [...new Set([...p, ...parts])]);
      setAdminInput("");
    } else {
      setEmployeeEmails((p) => [...new Set([...p, ...parts])]);
      setEmpInput("");
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiPut("/inventory/alert-settings", {
        adminEmails,
        employeeEmails,
        notifyOutOfStock,
        notifyLowStock,
        notifyShortageOrder,
      });
      toast.success("Alert email settings saved successfully!");
    } catch (err) {
      toast.error(err.message || "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-20 flex justify-center text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in duration-300">
      <div className="flex items-center gap-3.5">
        <button
          type="button"
          onClick={() => navigate("/admin")}
          className="p-2.5 rounded-xl border border-border bg-background hover:bg-secondary text-muted-foreground hover:text-foreground transition-all shrink-0 cursor-pointer shadow-xs"
          aria-label="Back to Dashboard"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Settings className="h-6 w-6 text-primary" />
            Admin Settings
          </h1>
          <p className="text-sm text-muted-foreground">
            Configure email recipients for Out of Stock, Low Stock, and Shortage Order alerts.
          </p>
        </div>
      </div>

      {/* Employee Emails */}
      <div className="rounded-2xl border border-border bg-card p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Mail className="h-5 w-5 text-emerald-600" />
          <div>
            <h2 className="font-semibold text-base">Employee Alert Emails</h2>
            <p className="text-xs text-muted-foreground">
              Storekeeper or procurement employee emails to notify on stockouts & shortage orders.
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <input
            type="email"
            value={empInput}
            onChange={(e) => setEmpInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addEmail("emp"))}
            placeholder="storekeeper@techware.com"
            className="flex-1 px-4 py-2 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
          <button
            type="button"
            onClick={() => addEmail("emp")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Add
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {employeeEmails.length === 0 ? (
            <span className="text-xs text-muted-foreground">No employee emails added yet.</span>
          ) : (
            employeeEmails.map((email) => (
              <span
                key={email}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20"
              >
                {email}
                <button
                  type="button"
                  onClick={() => setEmployeeEmails((p) => p.filter((e) => e !== email))}
                  className="hover:text-destructive cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))
          )}
        </div>
      </div>

      {/* Alert Triggers */}
      <div className="rounded-2xl border border-border bg-card p-6 space-y-3">
        <div className="flex items-center gap-2.5 mb-2">
          <Bell className="h-5 w-5 text-amber-600" />
          <h2 className="font-semibold text-base">Email Alert Triggers</h2>
        </div>

        {[
          {
            label: "Item Out of Stock",
            desc: "Send email when an item's stock reaches 0",
            checked: notifyOutOfStock,
            onChange: setNotifyOutOfStock,
          },
          {
            label: "Low Stock Alert",
            desc: "Send email when an item drops below minimum stock level",
            checked: notifyLowStock,
            onChange: setNotifyLowStock,
          },
          {
            label: "Shortage Order Created",
            desc: "Send email when an employee submits a shortage order request",
            checked: notifyShortageOrder,
            onChange: setNotifyShortageOrder,
          },
        ].map((item) => (
          <label
            key={item.label}
            className="flex items-center justify-between p-3.5 rounded-xl border border-border/60 hover:bg-secondary/40 cursor-pointer transition-colors"
          >
            <div>
              <div className="text-sm font-medium">{item.label}</div>
              <div className="text-xs text-muted-foreground">{item.desc}</div>
            </div>
            <input
              type="checkbox"
              checked={item.checked}
              onChange={(e) => item.onChange(e.target.checked)}
              className="w-4.5 h-4.5 rounded border-border text-primary"
            />
          </label>
        ))}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {saving ? "Saving..." : "Save Settings"}
        </button>
      </div>
    </div>
  );
};

export default AdminSettings;
