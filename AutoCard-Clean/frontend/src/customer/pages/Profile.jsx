import { useState, useEffect } from "react";
import CustomerBackButton from "../components/CustomerBackButton.jsx";
import { UserCircle, Building2, Mail, Phone, MapPin, Lock, KeyRound, Loader2 } from "lucide-react";
import { apiGet, apiPost } from "../../lib/api.js";
import { toast } from "sonner";
import { getAuthUser } from "../../lib/auth.js";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

const Profile = () => {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updatingPwd, setUpdatingPwd] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [formData, setFormData] = useState({
    fullName: "",
    companyName: "",
    phone: "",
    address: "",
    city: "",
    country: "",
  });

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    setLoading(true);
    try {
      const data = await apiGet("/customers/me/profile");
      
      setProfile(data.profile);
      setFormData({
        fullName: data.profile.fullName,
        companyName: data.profile.companyName || "",
        phone: data.profile.phone || "",
        address: data.profile.address || "",
        city: data.profile.city || "",
        country: data.profile.country || "",
      });
    } catch (err) {
      console.error("Failed to load profile:", err);
      toast.error(err.message || "Failed to load profile.");
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = () => {
    setEditing(true);
  };

  const handleCancel = () => {
    setEditing(false);
    setFormData({
      fullName: profile.fullName,
      companyName: profile.companyName || "",
      phone: profile.phone || "",
      address: profile.address || "",
      city: profile.city || "",
      country: profile.country || "",
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const data = await apiPatch("/customers/me/profile", formData);
      
      setProfile(data.profile);
      setEditing(false);
      toast.success("Profile updated successfully!");
    } catch (err) {
      console.error("Failed to update profile:", err);
      toast.error(err.message || "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading profile...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-4">
          <CustomerBackButton />
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
            <UserCircle className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold">My Profile</h1>
            <p className="text-sm text-muted-foreground">View your account information</p>
          </div>
        </div>
      </div>

      {/* Profile Card */}
      <div className="rounded-2xl bg-background border border-border card-shadow overflow-hidden">
        {/* Profile Header */}
        <div className="p-6 bg-gradient-to-r from-primary/5 to-primary/10 border-b border-border">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-full cta-gradient flex items-center justify-center text-white font-bold text-2xl overflow-hidden">
              {profile.profileImage ? (
                <img
                  src={`${API_BASE}${profile.profileImage}`}
                  alt={profile.fullName}
                  className="w-full h-full object-cover"
                />
              ) : (
                profile.fullName.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2)
              )}
            </div>
            <div>
              <h2 className="font-display text-xl font-bold">{profile.fullName}</h2>
              <p className="text-sm text-muted-foreground">{profile.email}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Customer since {new Date(profile.createdAt).toLocaleDateString()}
              </p>
            </div>
          </div>
        </div>

        {/* Profile Form */}
        <div className="p-6 space-y-6">
          {/* Personal Information */}
          <div>
            <h3 className="font-semibold text-lg mb-4">Personal Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2">
                  Full Name <span className="text-destructive">*</span>
                </label>
                <input
                  type="text"
                  name="fullName"
                  value={formData.fullName}
                  onChange={handleChange}
                  disabled
                  className="w-full px-4 py-2 rounded-lg border border-border bg-background disabled:bg-secondary/50 disabled:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Email Address</label>
                <input
                  type="email"
                  value={profile.email}
                  disabled
                  className="w-full px-4 py-2 rounded-lg border border-border bg-secondary/50 text-muted-foreground cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Phone Number</label>
                <input
                  type="tel"
                  name="phone"
                  value={formData.phone}
                  onChange={handleChange}
                  disabled
                  placeholder="+1 234 567 8900"
                  className="w-full px-4 py-2 rounded-lg border border-border bg-background disabled:bg-secondary/50 disabled:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Company Name</label>
                <input
                  type="text"
                  name="companyName"
                  value={formData.companyName}
                  onChange={handleChange}
                  disabled
                  placeholder="Your company name"
                  className="w-full px-4 py-2 rounded-lg border border-border bg-background disabled:bg-secondary/50 disabled:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            </div>
          </div>

          {/* Address Information */}
          <div>
            <h3 className="font-semibold text-lg mb-4">Address Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-2">Address</label>
                <input
                  type="text"
                  name="address"
                  value={formData.address}
                  onChange={handleChange}
                  disabled
                  placeholder="Street address"
                  className="w-full px-4 py-2 rounded-lg border border-border bg-background disabled:bg-secondary/50 disabled:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">City</label>
                <input
                  type="text"
                  name="city"
                  value={formData.city}
                  onChange={handleChange}
                  disabled
                  placeholder="City"
                  className="w-full px-4 py-2 rounded-lg border border-border bg-background disabled:bg-secondary/50 disabled:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Country</label>
                <input
                  type="text"
                  name="country"
                  value={formData.country}
                  onChange={handleChange}
                  disabled
                  placeholder="Country"
                  className="w-full px-4 py-2 rounded-lg border border-border bg-background disabled:bg-secondary/50 disabled:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Account Information */}
      <div className="rounded-2xl bg-background border border-border card-shadow p-6">
        <h3 className="font-semibold text-lg mb-4">Account Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
              <Mail className="h-5 w-5 text-blue-600" />
            </div>
            <div>
              <div className="text-sm font-medium">Email Address</div>
              <div className="text-sm text-muted-foreground">{profile.email}</div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center shrink-0">
              <Building2 className="h-5 w-5 text-green-600" />
            </div>
            <div>
              <div className="text-sm font-medium">Company</div>
              <div className="text-sm text-muted-foreground">{profile.companyName || "Not specified"}</div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-purple-100 flex items-center justify-center shrink-0">
              <Phone className="h-5 w-5 text-purple-600" />
            </div>
            <div>
              <div className="text-sm font-medium">Phone Number</div>
              <div className="text-sm text-muted-foreground">{profile.phone || "Not specified"}</div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center shrink-0">
              <MapPin className="h-5 w-5 text-amber-600" />
            </div>
            <div>
              <div className="text-sm font-medium">Location</div>
              <div className="text-sm text-muted-foreground">
                {profile.city && profile.country ? `${profile.city}, ${profile.country}` : "Not specified"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Password Reset & Forgot Password */}
      <div className="grid md:grid-cols-2 gap-6">
        <form
          onSubmit={async (e) => {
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
            setUpdatingPwd(true);
            try {
              await apiPost("/auth/change-password", { currentPassword, newPassword });
              toast.success("Password updated successfully!");
              setCurrentPassword("");
              setNewPassword("");
              setConfirmPassword("");
            } catch (err) {
              toast.error(err.message || "Failed to update password.");
            } finally {
              setUpdatingPwd(false);
            }
          }}
          className="rounded-2xl bg-background border border-border card-shadow p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <Lock className="h-5 w-5 text-primary" />
            <h3 className="font-semibold text-base">Reset Password</h3>
          </div>
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current Password"
            className="w-full px-4 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New Password"
            className="w-full px-4 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm New Password"
            className="w-full px-4 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <button
            type="submit"
            disabled={updatingPwd}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg cta-gradient text-white text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
          >
            {updatingPwd && <Loader2 className="h-4 w-4 animate-spin" />}
            {updatingPwd ? "Updating..." : "Reset Password"}
          </button>
        </form>

        <div className="rounded-2xl bg-background border border-border card-shadow p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-5 w-5 text-primary" />
              <h3 className="font-semibold text-base">Forgot Password</h3>
            </div>
            <p className="text-xs text-muted-foreground">
              Send a password reset link to your registered email ({profile.email}).
            </p>
          </div>
          <button
            type="button"
            disabled={sendingReset}
            onClick={async () => {
              setSendingReset(true);
              try {
                await apiPost("/auth/forgot-password", { email: profile.email });
                toast.success("Password reset instructions sent to your email.");
              } catch (err) {
                toast.error(err.message || "Failed to send password reset request.");
              } finally {
                setSendingReset(false);
              }
            }}
            className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg border border-border bg-secondary hover:bg-secondary/80 text-foreground text-sm font-medium transition-colors disabled:opacity-50 cursor-pointer w-fit"
          >
            {sendingReset && <Loader2 className="h-4 w-4 animate-spin" />}
            {sendingReset ? "Sending..." : "Send Reset Link"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default Profile;
