import type { MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// Icons as Stitch's rails in 13–27 draw them: 20px at optical size 20, filled
// for the page you are on.
export interface NavItem {
  href: string;
  label: string;
  icon: MaterialSymbolName;
  activeIcon: MaterialSymbolName;
}

export interface NavAccess {
  isOrgAdmin: boolean;
  managesTeam: boolean;
  /** Workload has a scope for them: a team, or a project they lead (21_workload BR-8, BR-17). */
  hasWorkloadScope?: boolean;
}

/**
 * The sidebar's links for one person. Which links show is a convenience; the
 * security boundary is in each module's services (Coding Standards §7).
 *
 * Nobody gets an Approvals link until it has a page (TS-9).
 */
export function navItems({ isOrgAdmin, managesTeam, hasWorkloadScope = false }: NavAccess): NavItem[] {
  return [
    { href: "/home", label: "Home", icon: ms.home, activeIcon: ms.home_fill1_opsz20 },
    { href: "/projects", label: "Projects", icon: ms.grid_view, activeIcon: ms.grid_view_fill1_opsz20 },
    // Everyone gets Issues and Dashboards: the service limits the rows to the
    // projects the person belongs to (ADR-0040, ADR-0044 §1).
    { href: "/issues", label: "Issues", icon: ms.list_alt, activeIcon: ms.list_alt_fill1_opsz20 },
    { href: "/notifications", label: "Inbox", icon: ms.mail, activeIcon: ms.mail_fill1_opsz20 },
    { href: "/dashboards", label: "Dashboards", icon: ms.trending_up, activeIcon: ms.trending_up_fill1_opsz20 },
    // Everyone, every active project (11_reports BR-10, ADR-0092).
    { href: "/reports/delivery", label: "Delivery", icon: ms.bar_chart, activeIcon: ms.bar_chart },
    { href: "/timesheets", label: "Timesheets", icon: ms.schedule, activeIcon: ms.schedule_fill1_opsz20 },
    // ADR-0032, and 21_workload.md BR-8 / BR-17.
    ...(managesTeam
      ? ([
          { href: "/my-team", label: "My team", icon: ms.account_tree, activeIcon: ms.account_tree_fill1_opsz20 },
        ] satisfies NavItem[])
      : []),
    ...(managesTeam || isOrgAdmin || hasWorkloadScope
      ? ([{ href: "/workload", label: "Workload", icon: ms.speed, activeIcon: ms.speed_fill1_opsz20 }] satisfies NavItem[])
      : []),
  ];
}

/** The gear at the bottom, for org admins only. */
export const ADMIN_ITEM: NavItem = {
  href: "/admin",
  label: "Admin",
  icon: ms.settings,
  activeIcon: ms.settings_fill1_opsz20,
};

// Pages that have no sidebar link of their own.
const OTHER_PAGES: { href: string; label: string }[] = [
  { href: "/profile", label: "Profile" },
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
