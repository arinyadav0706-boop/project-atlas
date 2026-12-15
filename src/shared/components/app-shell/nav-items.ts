import type { MaterialSymbolName } from "@/shared/components/icons/material-symbol";

// Icons as Stitch's rail draws them (screen 06): outlined at optical size 20,
// and filled for the page you are on, where the font's own size applies.
export interface NavItem {
  href: string;
  label: string;
  icon: MaterialSymbolName;
  activeIcon: MaterialSymbolName;
}

export interface NavAccess {
  isOrgAdmin: boolean;
  managesTeam: boolean;
}

/**
 * The sidebar's links for one person. Which links show is a convenience; the
 * security boundary is in each module's services (Coding Standards §7).
 *
 * Nobody gets an Approvals link until it has a page (TS-9).
 */
export function navItems({ isOrgAdmin, managesTeam }: NavAccess): NavItem[] {
  return [
    { href: "/home", label: "Home", icon: "home", activeIcon: "home:fill=1,opsz=22" },
    { href: "/projects", label: "Projects", icon: "grid_view", activeIcon: "grid_view:fill=1,opsz=22" },
    // Everyone gets Issues and Dashboards: the service limits the rows to the
    // projects the person belongs to (ADR-0040, ADR-0044 §1).
    { href: "/issues", label: "Issues", icon: "check_circle", activeIcon: "check_circle:fill=1,opsz=22" },
    { href: "/dashboards", label: "Dashboards", icon: "dashboard", activeIcon: "dashboard:fill=1,opsz=22" },
    { href: "/timesheets", label: "Timesheets", icon: "schedule", activeIcon: "schedule:fill=1,opsz=22" },
    // ADR-0032, and 21_workload.md BR-8.
    ...(managesTeam
      ? ([{ href: "/my-team", label: "My team", icon: "group", activeIcon: "group:fill=1,opsz=22" }] satisfies NavItem[])
      : []),
    ...(managesTeam || isOrgAdmin
      ? ([{ href: "/workload", label: "Workload", icon: "speed", activeIcon: "speed:fill=1,opsz=22" }] satisfies NavItem[])
      : []),
  ];
}

/** The gear at the bottom, for org admins only. */
export const ADMIN_ITEM: NavItem = {
  href: "/admin",
  label: "Admin",
  icon: "settings",
  activeIcon: "settings:fill=1,opsz=22",
};

// Pages that have no sidebar link of their own.
const OTHER_PAGES: { href: string; label: string }[] = [
  { href: "/profile", label: "Profile" },
  { href: "/notifications", label: "Inbox" },
  { href: "/developer", label: "Developer" },
];

/** What the top bar calls the page, when the page doesn't say. */
export function pageLabel(pathname: string): string {
  const all = [...navItems({ isOrgAdmin: true, managesTeam: true }), ADMIN_ITEM, ...OTHER_PAGES];
  return all.find((item) => isActivePath(pathname, item.href))?.label ?? "EAGLES";
}

/** True on the page itself and on anything under it. */
export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
