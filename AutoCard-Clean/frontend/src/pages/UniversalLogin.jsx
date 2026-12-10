import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { ShieldCheck, Mail, Lock, ArrowLeft, LogIn, Eye, EyeOff, Loader2 } from "lucide-react";
import { apiPost } from "../lib/api.js";
import { saveAuth } from "../lib/auth.js";


const UniversalLogin = () => {
  const navigate = useNavigate();
  const savedEmail = localStorage.getItem("universal_email") || "";
  const savedPassword = localStorage.getItem("universal_password") || "";
  const savedRememberMe = localStorage.getItem("universal_remember") === "true";
  const [formData, setFormData] = useState({ email: savedEmail, password: savedRememberMe ? savedPassword : "" });
  const [rememberMe, setRememberMe] = useState(savedRememberMe);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);

    try {
      // Universal login - backend determines the role
      const data = await apiPost("/auth/login", {
        email: formData.email,
        password: formData.password,
      });

      // Save or clear "Remember me" data
      if (rememberMe) {
        localStorage.setItem("universal_email", formData.email);
        localStorage.setItem("universal_password", formData.password);
        localStorage.setItem("universal_remember", "true");
      } else {
        localStorage.removeItem("universal_email");
        localStorage.removeItem("universal_password");
        localStorage.removeItem("universal_remember");
      }

      // Persist the authenticated session
      saveAuth(data.token, data.user);

      // Auto-redirect based on user role
      const roleRoutes = {
        ADMIN: "/admin",
        EMPLOYEE: "/employee",
        CUSTOMER: "/customer",
      };

      const redirectPath = roleRoutes[data.user.role] || "/";
      navigate(redirectPath);

      toast.success(`Welcome back, ${data.user.fullName}!`);
    } catch (err) {
      toast.error(err.message || "Login failed. Please check your credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    "w-full pl-11 pr-4 py-2.5 rounded-lg border border-border bg-background/90 text-foreground placeholder:text-muted-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 transition-shadow";

  return (
    <div className="min-h-screen flex items-center justify-center bg-card/30 relative overflow-hidden px-4">
      <div className="absolute inset-0 grid-overlay opacity-30" />
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-accent/5" />

      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="relative w-full max-w-md z-10"
      >
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Home
        </Link>

        <div className="rounded-2xl bg-background/95 backdrop-blur-md border border-border card-shadow p-8">
          {/* Header with Prominent Company Logo */}
          <div className="flex flex-col items-center text-center mb-8">
            <img
              src="/techwareLogo.svg"
              alt="Techware Automation India Logo"
              className="h-24 sm:h-28 w-auto object-contain mb-4 transition-transform hover:scale-105"
            />
            <h1 className="font-display text-2xl font-bold">Techware Management System</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Sign in to access your dashboard
            </p>
          </div>

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Email or Username */}
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                className={inputClass}
                placeholder="Email or Username"
                value={formData.email}
                onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
                required
                autoComplete="username"
              />
            </div>

            {/* Password */}
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type={showPassword ? "text" : "password"}
                className={inputClass + " pr-11"}
                placeholder="Password"
                value={formData.password}
                onChange={(e) => setFormData((p) => ({ ...p, password: e.target.value }))}
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {/* Remember & Forgot */}
            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2 text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-border"
                />
                Remember me
              </label>
              <a href="#" className="text-primary hover:underline">
                Forgot password?
              </a>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={submitting}
              className="w-full cta-gradient text-white font-semibold py-3 rounded-lg hover:opacity-90 transition-opacity flex items-center justify-center gap-2 text-sm disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Signing In...
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" /> Sign In
                </>
              )}
            </button>
          </form>

         
        </div>
      </motion.div>
    </div>
  );
};

export default UniversalLogin;
