import { AdminCapability } from "@/features/admin/authz/capabilities";
import type { MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// The admin console's sections are registry entries, not hardcoded markup
// (ADR-0022 §3). A new admin area (Users, Roles, Policy, Billing) is one entry
// here + its page — the console renders whatever the actor's capabilities allow,
// so nothing else changes. This is the "compatible with future modules without
// breaking changes" guarantee, concretely.
export interface AdminSection {
  id: string;
  label: string;
  href: string;
  capability: AdminCapability;
  /** Stitch 24's outline icon; the open section shows the filled one. */
  icon: MaterialSymbolName;
  iconFilled: MaterialSymbolName;
  order: number;
}

export const ADMIN_SECTIONS: readonly AdminSection[] = [
  {
    id: "organization",
    label: "Organization",
    href: "/admin/organization",
    capability: AdminCapability.MANAGE_ORGANIZATION,
    icon: ms.corporate_fare,
    iconFilled: ms.corporate_fare_fill1,
    order: 10,
  },
  {
    id: "users",
    label: "Users",
    href: "/admin/users",
    capability: AdminCapability.MANAGE_USERS,
    icon: ms.group,
    iconFilled: ms.group_fill1,
    order: 15,
  },
  {
    id: "teams",
    label: "Teams",
    href: "/admin/teams",
    capability: AdminCapability.MANAGE_TEAMS,
    icon: ms.groups,
    iconFilled: ms.groups_fill1,
    order: 18,
  },
  {
    // Between Teams and Custom fields (Stitch 30, ADR-0084).
    id: "timesheets",
    label: "Timesheets",
    href: "/admin/timesheets",
    capability: AdminCapability.MANAGE_TIMESHEETS,
    icon: ms.schedule,
    iconFilled: ms.schedule_fill1,
    order: 18.5,
  },
  {
    id: "custom-fields",
    label: "Custom fields",
    href: "/admin/custom-fields",
    capability: AdminCapability.MANAGE_CUSTOM_FIELDS,
    icon: ms.tune,
    iconFilled: ms.tune_fill1,
    order: 19,
  },
  {
    id: "code",
    label: "Code",
    href: "/admin/code",
    capability: AdminCapability.MANAGE_CODE_CONNECTIONS,
    icon: ms.code,
    iconFilled: ms.code_fill1,
    order: 20,
  },
  {
    id: "feature-flags",
    label: "Feature flags",
    href: "/admin/feature-flags",
    capability: AdminCapability.MANAGE_FEATURE_FLAGS,
    icon: ms.flag,
    iconFilled: ms.flag_fill1,
    order: 20,
  },
  {
    id: "audit-log",
    label: "Audit log",
    href: "/admin/audit-log",
    capability: AdminCapability.VIEW_AUDIT_LOG,
    icon: ms.history,
    iconFilled: ms.history_fill1,
    order: 30,
  },
];
