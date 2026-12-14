import {
  CircleCheck,
  Clock3,
  FolderKanban,
  GaugeCircle,
  House,
  LayoutDashboard,
  Network,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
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
    { href: "/home", label: "Home", icon: House },
    { href: "/projects", label: "Projects", icon: FolderKanban },
    // Everyone gets Issues and Dashboards: the service limits the rows to the
    // projects the person belongs to (ADR-0040, ADR-0044 §1).
    { href: "/issues", label: "Issues", icon: CircleCheck },
    { href: "/dashboards", label: "Dashboards", icon: LayoutDashboard },
    { href: "/timesheets", label: "Timesheets", icon: Clock3 },
    // ADR-0032, and 21_workload.md BR-8.
    ...(managesTeam ? [{ href: "/my-team", label: "My team", icon: Network }] : []),
    ...(managesTeam || isOrgAdmin
      ? [{ href: "/workload", label: "Workload", icon: GaugeCircle }]
      : []),
  ];
}

/** The gear at the bottom, for org admins only. */
export const ADMIN_ITEM: NavItem = { href: "/admin", label: "Admin", icon: Settings };

/** True on the page itself and on anything under it. */
export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
