import { useState, useEffect, useRef } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { Menu, X, LogOut, ChevronLeft, ChevronDown, Bell, Settings } from "lucide-react";
import { adminModules } from "./modules.js";
import { getAuthUser, clearAuth } from "../lib/auth.js";
import ThemeToggle from "../components/ThemeToggle.jsx";
import { usePoll } from "../lib/pollContext.jsx";

const AdminLayout = () => {
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const profileDropdownRef = useRef(null);
  const notifDropdownRef = useRef(null);
  const user = getAuthUser();
  const { adminPendingCount, adminPendingItems } = usePoll();

  // Redirect to login if not authenticated as admin — must be inside useEffect
  useEffect(() => {
    if (!user || user.role !== "ADMIN") {
      navigate("/login", { replace: true });
    }
  }, [navigate, user]);

  const [seenNotifCount, setSeenNotifCount] = useState(() => {
    const saved = Number(localStorage.getItem("admin_seen_notif_count") || 0);
    return Number.isFinite(saved) ? saved : 0;
  });

  useEffect(() => {
    if (adminPendingCount < seenNotifCount) {
      setSeenNotifCount(adminPendingCount);
      localStorage.setItem("admin_seen_notif_count", String(adminPendingCount));
    }
  }, [adminPendingCount, seenNotifCount]);

  const unreadNotifCount = Math.max(0, adminPendingCount - seenNotifCount);

  // Close profile dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        profileDropdownRef.current &&
        !profileDropdownRef.current.contains(event.target)
      ) {
        setProfileOpen(false);
      }
      if (
        notifDropdownRef.current &&
        !notifDropdownRef.current.contains(event.target)
      ) {
        setNotifOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleLogout = () => {
    clearAuth();
    navigate("/login");
  };

  // While redirecting, render nothing
  if (!user || user.role !== "ADMIN") return null;

  const sidebarContent = (
    <>
      <div className="h-16 flex items-center px-6 border-b border-border">
        <Link to="/admin" className="flex items-center gap-3">
          {/* Logo */}
          <img
            src="/techwareLogo.svg"
            alt="Techware"
            className="h-10 w-10 object-contain"
          />

          {/* App Name */}
          <div className="flex flex-col">
            <span className="text-[16px] font-bold leading-tight text-[#2A3791]">
              Techware
            </span>

            <span className="text-[10px] font-semibold leading-tight text-[#2A3791]">
              Management{" "}
              <span className="text-[10px] font-semibold leading-tight text-[#339DE0]">
                System
              </span>
            </span>
          </div>
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {adminModules.map(({ key, label, path, icon: Icon }) => (
          <NavLink
            key={key}
            to={path}
            end={path === "/admin"}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "text-black dark:text-white hover:bg-secondary hover:text-black dark:hover:text-white"
              }`
            }
          >
            <Icon className="h-4.5 w-4.5 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="p-3 border-t border-border">
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-black dark:text-white hover:bg-destructive/10 hover:text-destructive transition-colors"
          aria-label="Logout"
        >
          <LogOut className="h-4.5 w-4.5" />
          Logout
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-secondary/30 flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex flex-col w-64 bg-background border-r border-border fixed inset-y-0 left-0 z-40">
        {sidebarContent}
      </aside>

      {/* Mobile sidebar */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-foreground/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative flex flex-col w-64 bg-background border-r border-border">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-4 text-muted-foreground hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main content */}
      <div className="flex-1 min-w-0 max-w-full overflow-x-hidden lg:ml-64 lg:max-w-[calc(100vw-16rem)] flex flex-col min-h-screen">
        <header className="fixed top-0 left-0 right-0 lg:left-64 h-16 bg-background/95 backdrop-blur-md border-b border-border/80 shadow-xs flex items-center justify-between px-4 lg:px-8 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-secondary text-foreground transition-colors"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20">
              <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
              <span className="text-xs font-semibold text-primary tracking-wide">Admin Portal</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* 🔔 Live Notification Bell */}
            <div className="relative" ref={notifDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setSeenNotifCount(adminPendingCount);
                  localStorage.setItem("admin_seen_notif_count", String(adminPendingCount));
                }}
                className="relative h-9 w-9 rounded-xl border border-border/70 bg-secondary/40 hover:bg-secondary flex items-center justify-center transition-colors text-muted-foreground hover:text-foreground"
                aria-label={`Notifications${adminPendingCount ? `, ${adminPendingCount} pending` : ""}`}
                title="Approvals"
              >
                <Bell className="h-5 w-5" />
                {adminPendingCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
                    {adminPendingCount > 99 ? "99+" : adminPendingCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-full mt-2 w-80 rounded-xl border border-border bg-background shadow-xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                    <span className="text-sm font-bold text-foreground">Pending Requests</span>
                    {adminPendingCount > 0 && (
                      <span className="text-xs font-bold bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400 px-2 py-0.5 rounded-full">
                        {adminPendingCount} pending
                      </span>
                    )}
                  </div>
                  {adminPendingItems.length === 0 ? (
                    <div className="px-4 py-6 text-center text-sm text-muted-foreground">
                      ✅ All caught up! No pending requests.
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto divide-y divide-border">
                      {adminPendingItems.slice(0, 8).map((item) => (
                        <button
                          type="button"
                          key={item.id}
                          onClick={() => {
                            setNotifOpen(false);
                            navigate(`/admin/approvals?requestId=${encodeURIComponent(item.id)}`);
                          }}
                          className="w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-secondary/60 transition-colors"
                        >
                          <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0 mt-1.5" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground truncate">{item.subject || "New Request"}</p>
                            <p className="text-xs text-muted-foreground truncate">{item.employee?.fullName || item.employee?.user?.fullName || "Employee"}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="border-t border-border px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => { setNotifOpen(false); navigate("/admin/approvals"); }}
                      className="w-full text-xs font-semibold text-primary hover:underline text-center"
                    >
                      View All in Approvals →
                    </button>
                  </div>
                </div>
              )}
            </div>

            <ThemeToggle />

            {/* Profile Dropdown */}
            <div className="relative" ref={profileDropdownRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-secondary transition-colors"
                aria-label="Open profile menu"
              >
                {/* Name & Email */}
                <div className="text-right hidden sm:block">
                  <div className="text-sm font-semibold text-foreground">
                    {user?.fullName || "System Admin"}
                  </div>

                  <div className="text-xs text-muted-foreground">
                    {user?.email || ""}
                  </div>
                </div>

                {/* Avatar */}
                <div className="w-9 h-9 rounded-full cta-gradient flex items-center justify-center text-white font-semibold text-sm">
                  {user?.fullName
                    ? user.fullName
                        .split(" ")
                        .map((n) => n[0])
                        .join("")
                        .toUpperCase()
                        .slice(0, 2)
                    : "AD"}
                </div>

                <ChevronDown
                  className={`h-4 w-4 text-muted-foreground transition-transform ${
                    profileOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {/* Dropdown */}
              {profileOpen && (
                <div className="absolute right-0 top-full mt-2 w-56 rounded-xl border border-border bg-background shadow-lg z-50 overflow-hidden">
                  {/* User Info */}
                  <div className="px-4 py-3 border-b border-border">
                    <div className="text-sm font-semibold text-foreground">
                      {user?.fullName || "System Admin"}
                    </div>

                    <div className="text-xs text-muted-foreground mt-0.5">
                      {user?.email || ""}
                    </div>
                  </div>

                  {/* <Link
                    to="/admin/settings"
                    onClick={() => setProfileOpen(false)}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm text-foreground hover:bg-secondary transition-colors border-t border-border"
                  >
                    <Settings className="h-4 w-4 text-muted-foreground" />
                    Settings
                  </Link> */}

                  {/* Logout */}
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      handleLogout();
                    }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm text-destructive hover:bg-destructive/10 transition-colors border-t border-border"
                  >
                    <LogOut className="h-4 w-4" />
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 overflow-x-hidden px-4 pb-4 pt-20 lg:px-8 lg:pb-8 lg:pt-24 relative">
          {/* Subtle Transparent Company Watermark on every admin page for PC, Tablet & Mobile */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none fixed inset-0 flex items-center justify-center z-0 overflow-hidden lg:pl-64 pt-16"
          >
            <img
              src="/techwareLogo.svg"
              alt=""
              className="w-[70vw] max-w-[500px] sm:w-[55vw] sm:max-w-[580px] md:w-[45vw] md:max-w-[650px] h-auto object-contain opacity-[0.035] dark:opacity-[0.05] filter grayscale transition-opacity"
            />
          </div>

          <div className="relative z-10">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
