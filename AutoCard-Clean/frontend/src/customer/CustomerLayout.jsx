import { useState, useEffect, useRef } from "react";
import { Link, NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
import { Menu, X, LogOut, ChevronDown, UserCircle } from "lucide-react";
import { customerModules, getCustomerModulesByPermissions } from "./modules.js";
import { getAuthUser, clearAuth } from "../lib/auth.js";
import { apiGet } from "../lib/api.js";
import ThemeToggle from "../components/ThemeToggle.jsx";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

const CustomerLayout = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileDropdownRef = useRef(null);
  const [user, setUser] = useState(null);
  const [visibleModules, setVisibleModules] = useState(customerModules);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const authUser = getAuthUser();

    if (!authUser || (authUser.role !== "CUSTOMER" && authUser.role !== "ADMIN")) {
      navigate("/login", { replace: true });
      return;
    }

    setUser(authUser);

    // Fetch customer permissions
    const loadPermissions = async () => {
      try {
        if (authUser.role === "ADMIN") {
          setVisibleModules(customerModules);
          return;
        }
        const data = await apiGet("/roles-access/me/permissions");
        if (data?.permissions) {
          const filtered = getCustomerModulesByPermissions(data.permissions);
          setVisibleModules(filtered);
        }
      } catch (err) {
        console.error("Failed to load customer permissions:", err);
      }
    };

    loadPermissions();
  }, [navigate, location.pathname]);

  const handleLogout = () => {
    console.log("🚪 [Customer Layout] Logging out");
    clearAuth();
    navigate("/login");
  };

  const sidebarContent = (
    <>
      <div className="h-16 flex items-center px-6 border-b border-border">
        <Link to="/customer" className="flex items-center gap-3">
          <img
            src="/techwareLogo.svg"
            alt="Techware"
            className="h-10 w-10 object-contain"
          />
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
        {visibleModules.map(({ key, label, path, icon: Icon }) => (
          <NavLink
            key={key}
            to={path}
            end={path === "/customer"}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "text-black dark:text-white hover:bg-secondary"
              }`
            }
          >
            <Icon className="h-4.5 w-4.5 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>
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
          <div className="absolute inset-0 bg-foreground/40" onClick={() => setMobileOpen(false)} />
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
      <div className="flex-1 lg:ml-64 flex flex-col min-h-screen">
        <header className="h-16 bg-background border-b border-border flex items-center justify-between px-4 lg:px-8 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden text-foreground"
              aria-label="Open menu"
            >
              <Menu className="h-6 w-6" />
            </button>

          </div>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <div className="relative" ref={profileDropdownRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((p) => !p)}
                className="flex items-center gap-2.5 rounded-xl px-2 py-1 hover:bg-secondary/80 transition-colors cursor-pointer"
              >
                <div className="text-right hidden sm:block">
                  <div className="text-sm font-semibold text-foreground">{user?.fullName || "Customer"}</div>
                  <div className="text-xs text-muted-foreground">{user?.email || ""}</div>
                </div>
                <div className="w-9 h-9 rounded-full cta-gradient flex items-center justify-center text-white font-semibold text-sm overflow-hidden">
                  {user?.profileImage ? (
                    <img
                      src={`${API_BASE}${user.profileImage}`}
                      alt={user.fullName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    user?.fullName ? user.fullName.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2) : "CU"
                  )}
                </div>
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-xl border border-border bg-background shadow-lg py-1.5 z-50">
                  <Link
                    to="/customer/profile"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-foreground hover:bg-secondary transition-colors"
                  >
                    <UserCircle className="h-4 w-4 text-muted-foreground" />
                    My Profile
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default CustomerLayout;
