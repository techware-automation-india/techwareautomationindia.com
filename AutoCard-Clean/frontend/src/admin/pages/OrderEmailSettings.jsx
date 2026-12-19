import { useEffect, useState } from "react";
import { Mail, Plus, X, Save, Loader2, ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { apiGet, apiPut } from "../../lib/api.js";
import { toast } from "sonner";

export default function OrderEmailSettings() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [emails, setEmails] = useState([]);
  const [emailInput, setEmailInput] = useState("");
  const [notifyShortageItem, setNotifyShortageItem] = useState(true);
  const [notifyOutOfStockItem, setNotifyOutOfStockItem] = useState(true);
  const [notifyViewInventoryOrder, setNotifyViewInventoryOrder] = useState(true);
  const [outOfStockDays, setOutOfStockDays] = useState([5]);
  const [outOfStockTime, setOutOfStockTime] = useState("17:00");
  const [shortageDigestTime, setShortageDigestTime] = useState("17:00");

  useEffect(() => {
    setLoading(true);
    apiGet("/requests/order-email-settings")
      .then((res) => {
        setEmails(Array.isArray(res?.adminOrderEmails) ? res.adminOrderEmails : []);
        setNotifyShortageItem(res?.notifyShortageItem ?? true);
        setNotifyOutOfStockItem(res?.notifyOutOfStockItem ?? true);
        setNotifyViewInventoryOrder(res?.notifyViewInventoryOrder ?? true);
        setOutOfStockDays(
          Array.isArray(res?.outOfStockDays) && res.outOfStockDays.length > 0
            ? res.outOfStockDays.map(Number)
            : [res?.outOfStockDay ?? 5]
        );
        setOutOfStockTime(res?.outOfStockTime || "17:00");
        setShortageDigestTime(res?.shortageDigestTime || "17:00");
      })
      .catch((err) => {
        toast.error(err.message || "Failed to load email settings.");
      })
      .finally(() => setLoading(false));
  }, []);

  const isValidEmail = (val) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);

  const handleAddEmail = async () => {
    const trimmed = emailInput.trim();
    if (!trimmed) return;
    if (!isValidEmail(trimmed)) {
      toast.error("Please enter a valid email address.");
      return;
    }
    if (emails.includes(trimmed)) {
      toast.error("This email is already added.");
      return;
    }
    const nextEmails = [...emails, trimmed];
    setEmails(nextEmails);
    setEmailInput("");
    try {
      await apiPut("/requests/order-email-settings", {
        adminOrderEmails: nextEmails,
        notifyShortageItem,
        notifyOutOfStockItem,
        notifyViewInventoryOrder,
        outOfStockDay: outOfStockDays[0] ?? 5,
        outOfStockDays,
        outOfStockTime,
        shortageDigestTime,
      });
      toast.success("Email added and saved.");
    } catch (err) {
      toast.error(err.message || "Failed to save email.");
    }
  };

  const handleRemoveEmail = async (target) => {
    const nextEmails = emails.filter((e) => e !== target);
    setEmails(nextEmails);
    try {
      await apiPut("/requests/order-email-settings", {
        adminOrderEmails: nextEmails,
        notifyShortageItem,
        notifyOutOfStockItem,
        notifyViewInventoryOrder,
        outOfStockDay: outOfStockDays[0] ?? 5,
        outOfStockDays,
        outOfStockTime,
        shortageDigestTime,
      });
      toast.success("Email removed and saved.");
    } catch (err) {
      toast.error(err.message || "Failed to remove email.");
    }
  };

  const handleSave = async () => {
    let nextEmails = [...emails];
    const pending = emailInput.trim();
    if (pending) {
      if (!isValidEmail(pending)) {
        toast.error("Please enter a valid email address.");
        return;
      }
      if (!nextEmails.includes(pending)) {
        nextEmails.push(pending);
      }
      setEmails(nextEmails);
      setEmailInput("");
    }
    setSaving(true);
    try {
      const res = await apiPut("/requests/order-email-settings", {
        adminOrderEmails: nextEmails,
        notifyShortageItem,
        notifyOutOfStockItem,
        notifyViewInventoryOrder,
        outOfStockDay: outOfStockDays[0] ?? 5,
        outOfStockDays,
        outOfStockTime,
        shortageDigestTime,
      });
      setEmails(Array.isArray(res?.adminOrderEmails) ? res.adminOrderEmails : nextEmails);
      toast.success("Admin order settings updated!");
    } catch (err) {
      toast.error(err.message || "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 py-4">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="rounded-lg border border-border p-2 text-muted-foreground hover:bg-secondary transition-colors"
          aria-label="Back"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
          <Mail className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold">Admin Order Settings</h1>
          <p className="text-sm text-muted-foreground">
            Add Admin email addresses to receive View Inventory order requests with Approve/Reject links.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-background card-shadow p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-foreground">
            Admin Notification Emails
          </h2>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-primary/10 text-primary">
            {emails.length} {emails.length === 1 ? "Recipient" : "Recipients"}
          </span>
        </div>

        <div className="flex gap-2">
          <input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddEmail();
              }
            }}
            placeholder="Enter admin email (e.g. admin@company.com)"
            className="flex-1 px-4 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <button
            type="button"
            onClick={handleAddEmail}
            className="px-4 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold hover:opacity-90 flex items-center gap-1.5 shrink-0"
          >
            <Plus className="h-4 w-4" /> Add
          </button>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading emails...
          </div>
        ) : emails.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">
            No admin emails added yet. Add at least one email above and click Save.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {emails.map((email) => (
              <span
                key={email}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-semibold border border-primary/20"
              >
                {email}
                <button
                  type="button"
                  onClick={() => handleRemoveEmail(email)}
                  className="hover:text-destructive"
                  aria-label={`Remove ${email}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="space-y-2.5 pt-2 border-t border-border">
          <h3 className="font-display text-sm font-bold text-foreground">
            Email Notification Triggers
          </h3>
          {[
            {
              label: "Shortage Item Request",
              desc: "Send email when an employee submits a shortage item request",
              checked: notifyShortageItem,
              onChange: setNotifyShortageItem,
            },
            {
              label: "Out of Stock Item",
              desc: "Send email when an item is out of stock (0 qty)",
              checked: notifyOutOfStockItem,
              onChange: setNotifyOutOfStockItem,
            },
            {
              label: "Order Item by View Inventory",
              desc: "Send email when an employee submits an order from View Inventory",
              checked: notifyViewInventoryOrder,
              onChange: setNotifyViewInventoryOrder,
            },
          ].map((item) => (
            <label
              key={item.label}
              className="flex items-center justify-between p-3 rounded-xl border border-border/60 hover:bg-secondary/40 cursor-pointer transition-colors"
            >
              <div>
                <div className="text-sm font-medium">{item.label}</div>
                <div className="text-xs text-muted-foreground">{item.desc}</div>
              </div>
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(e) => item.onChange(e.target.checked)}
                className="w-4 h-4 rounded border-border text-primary"
              />
            </label>
          ))}
          {/* Weekly Out-of-Stock Schedule */}
          <div className="p-3.5 rounded-xl border border-border/60 bg-secondary/10 space-y-3">
            <div className="text-sm font-medium text-foreground">
              Weekly Out-of-Stock Email Schedule
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">
                  Select Days
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { val: 0, label: "Sun" },
                    { val: 1, label: "Mon" },
                    { val: 2, label: "Tue" },
                    { val: 3, label: "Wed" },
                    { val: 4, label: "Thu" },
                    { val: 5, label: "Fri" },
                    { val: 6, label: "Sat" },
                  ].map((d) => {
                    const active = outOfStockDays.includes(d.val);
                    return (
                      <button
                        key={d.val}
                        type="button"
                        onClick={() =>
                          setOutOfStockDays((prev) =>
                            prev.includes(d.val)
                              ? prev.length > 1
                                ? prev.filter((x) => x !== d.val)
                                : prev
                              : [...prev, d.val].sort()
                          )
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          active
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-muted-foreground border-border hover:bg-secondary"
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">
                  Select Time
                </label>
                <input
                  type="time"
                  value={outOfStockTime}
                  onChange={(e) => setOutOfStockTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm text-foreground"
                />
              </div>
            </div>
          </div>

          {/* Daily Normal Shortage Digest Time */}
          <div className="p-3.5 rounded-xl border border-border/60 bg-secondary/10 space-y-2">
            <div className="text-sm font-medium text-foreground">
              Daily Normal Shortage Digest Time
            </div>
            <p className="text-xs text-muted-foreground">
              Combines all Normal-urgency shortage/out-of-stock requests and sends one daily email with PDF.
            </p>
            <input
              type="time"
              value={shortageDigestTime}
              onChange={(e) => setShortageDigestTime(e.target.value)}
              className="w-full sm:w-56 px-3 py-2 rounded-xl border border-border bg-background text-sm text-foreground"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-border">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || loading}
            className="px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 flex items-center gap-2"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </div>
    </div>
  );
}
