import { useState } from "react";
import CustomerBackButton from "../components/CustomerBackButton.jsx";
import { Settings as SettingsIcon, Lock, KeyRound, Mail, Loader2 } from "lucide-react";
import { apiPost } from "../../lib/api.js";
import { getAuthUser } from "../../lib/auth.js";
import { toast } from "sonner";

const Settings = () => {
  const user = getAuthUser();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updating, setUpdating] = useState(false);

  const [forgotEmail, setForgotEmail] = useState(user?.email || "");
  const [sendingReset, setSendingReset] = useState(false);

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!currentPassword || !newPassword || !confirmPassword) {
      toast.error("Please fill in all password fields.");
      return;
    }
    if (newPassword.length < 6) {
      toast.error("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New password and confirm password do not match.");
      return;
    }

    setUpdating(true);
    try {
      await apiPost("/auth/change-password", { currentPassword, newPassword });
      toast.success("Password updated successfully!");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      toast.error(err.message || "Failed to update password.");
    } finally {
      setUpdating(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    if (!forgotEmail.trim()) {
      toast.error("Please enter your email address.");
      return;
    }

    setSendingReset(true);
    try {
      await apiPost("/auth/forgot-password", { email: forgotEmail.trim() });
      toast.success("Password reset instructions sent to your email.");
    } catch (err) {
      toast.error(err.message || "Failed to send password reset request.");
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-4">
        <CustomerBackButton />
        <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
          <SettingsIcon className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold">Settings</h1>
          <p className="text-sm text-muted-foreground">Password reset and forgot password</p>
        </div>
      </div>

      {/* Reset Password */}
      <form
        onSubmit={handleResetPassword}
        className="rounded-2xl bg-background border border-border card-shadow p-6 space-y-4"
      >
        <div className="flex items-center gap-3 mb-2">
          <Lock className="h-5 w-5 text-primary" />
          <h3 className="font-semibold text-lg">Reset Password</h3>
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Current Password</label>
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Enter current password"
            className="w-full px-4 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">New Password</label>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Enter new password"
            className="w-full px-4 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Confirm New Password</label>
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
            className="w-full px-4 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        <button
          type="submit"
          disabled={updating}
          className="inline-flex items-center gap-2 px-6 py-2 rounded-lg cta-gradient text-white font-medium hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
        >
          {updating && <Loader2 className="h-4 w-4 animate-spin" />}
          {updating ? "Updating..." : "Reset Password"}
        </button>
      </form>

      {/* Forgot Password */}
      <form
        onSubmit={handleForgotPassword}
        className="rounded-2xl bg-background border border-border card-shadow p-6 space-y-4"
      >
        <div className="flex items-center gap-3 mb-2">
          <KeyRound className="h-5 w-5 text-primary" />
          <div>
            <h3 className="font-semibold text-lg">Forgot Password</h3>
            <p className="text-xs text-muted-foreground">
              Send a password reset link to your registered email address.
            </p>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Registered Email</label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="email"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder="Enter your email"
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={sendingReset}
          className="inline-flex items-center gap-2 px-6 py-2 rounded-lg border border-border bg-secondary hover:bg-secondary/80 text-foreground font-medium transition-colors disabled:opacity-50 cursor-pointer"
        >
          {sendingReset && <Loader2 className="h-4 w-4 animate-spin" />}
          {sendingReset ? "Sending..." : "Send Reset Link"}
        </button>
      </form>
    </div>
  );
};

export default Settings;
