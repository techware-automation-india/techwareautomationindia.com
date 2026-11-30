import {
  LayoutDashboard,
  UserCircle,
  FolderKanban,
  FileText,
  ShoppingBag,
  FileArchive,
  Receipt,
  Headphones,
  Bell,
  Settings,
} from "lucide-react";

// Customer panel modules
export const customerModules = [
  {
    key: "overview",
    label: "Dashboard",
    path: "/customer",
    icon: LayoutDashboard,
    description: "Overview of your projects and requests.",
  },
  {
    key: "projects",
    label: "My Projects",
    path: "/customer/projects",
    icon: FolderKanban,
    description: "Track your projects, milestones, and documentation.",
  },
  {
    key: "requests",
    label: "Requests",
    path: "/customer/requests",
    icon: FileText,
    description: "Submit and track your service requests.",
  },
  {
    key: "catalog",
    label: "Product Catalog",
    path: "/customer/catalog",
    icon: ShoppingBag,
    description: "Browse automation parts, sizes, and place order requests.",
  },
  {
    key: "orders",
    label: "My Orders",
    path: "/customer/orders",
    icon: Receipt,
    description: "View and track your submitted product orders.",
  },
  
  {
    key: "documents",
    label: "Documents",
    path: "/customer/documents",
    icon: FileArchive,
    description: "Access your project documents and files.",
  },
  
  {
    key: "support",
    label: "Support",
    path: "/customer/support",
    icon: Headphones,
    description: "Get help and contact support team.",
  },
  {
    key: "notifications",
    label: "Notifications",
    path: "/customer/notifications",
    icon: Bell,
    description: "View all your notifications.",
  },
  {
    key: "settings",
    label: "Settings",
    path: "/customer/settings",
    icon: Settings,
    description: "Manage your account settings.",
  },
];

/**
 * Get customer modules to display based on permissions
 * @param {Object} permissions - Permission map from API
 * @returns {Array} - Filtered modules
 */
export function getCustomerModulesByPermissions(permissions = {}) {
  const permKeys = Object.keys(permissions);

  // If no role permissions configured, show default customer modules
  if (permKeys.length === 0) {
    return customerModules;
  }

  return customerModules.filter((module) => {
    // Overview and profile always accessible
    if (module.key === "overview" || module.key === "profile" || module.key === "settings") {
      return true;
    }

    const direct = permissions[module.key]?.canView || permissions[module.key] === true;
    const projectPerm =
      module.key === "projects" &&
      (permissions["my-projects"]?.canView ||
        permissions["my-projects"] === true ||
        permissions["projects"]?.canView ||
        permissions["projects"] === true ||
        permissions["customer-projects"]?.canView ||
        permissions["customer-projects"] === true);

    return direct || projectPerm;
  });
}
