"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/shared/components/ui/confirm-dialog";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest, ApiRequestError } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { RISE, stagger } from "@/shared/components/settings/settings-parts";
import {
  AdminPill,
  BODY_ROW,
  FilterPill,
  HEAD_ROW,
  LIST_CARD,
  SearchPill,
} from "@/features/admin/components/admin-parts";
import { useIsClient } from "@/features/timesheets/hooks/use-is-client";
import { lastLoginLabel } from "@/features/user-management/lib/last-login";
import { InviteUserButton } from "./invite-user-button";
import type { GrantableCapability } from "@/features/admin/authz/capabilities";
import type {
  ManagedUserDto,
  ManagedUserPageDto,
  OrgRoleDto,
  UserTotalsDto,
} from "@/features/user-management/types/user-management.types";

type Filters = { q: string; role: string; status: string; capability: string };

// The grants there are (ADR-0083, ADR-0090); the Role filter offers each as a
// role of its own.
const GRANTS: {
  capability: GrantableCapability;
  filter: string;
  chip: string;
  chipIcon: MaterialSymbolName;
  chipTone: string;
  menu: string;
  hint: string;
}[] = [
  {
    capability: "VIEW_TIME_REPORTS",
    filter: "Time reports",
    chip: "Time reports",
    chipIcon: ms.visibility,
    chipTone:
      "bg-[#E6F5F4] text-[#12766F] dark:bg-[color-mix(in_srgb,#1A9C95_18%,transparent)] dark:text-[#5CCFC8]",
    menu: "Can view time reports",
    hint: "See everyone's timesheets, read-only",
  },
  {
    capability: "CREATE_PROJECTS",
    filter: "Creates projects",
    chip: "Creates projects",
    chipIcon: ms.layers,
    // #1C6EC9 on #EAF3FD passes (the admin blue, UI-73 a).
    chipTone: "bg-[#EAF3FD] text-[#1C6EC9] dark:bg-accent-tint dark:text-primary-ink",
    menu: "Can create projects",
    hint: "Create projects and review requests when creation is limited",
  },
];
const isGrant = (value: string): value is GrantableCapability =>
  GRANTS.some((g) => g.capability === value);

type TileId = "all" | "active" | "deactivated" | "admins";

// Each tile sets exactly its own filter and clears the other (ADR-0080).
const TILES: {
  id: TileId;
  label: string;
  icon: MaterialSymbolName;
  tile: string;
  filter: { role?: string; status?: string };
}[] = [
  {
    id: "all",
    label: "All",
    icon: ms.group_fill1,
    tile: "bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink",
    filter: {},
  },
  {
    id: "active",
    label: "Active",
    icon: ms.check_circle_fill1,
    tile: "bg-[#EBFBEE] text-[#40C057] dark:bg-success-tint dark:text-success-ink",
    filter: { status: "active" },
  },
  {
    id: "deactivated",
    label: "Deactivated",
    icon: ms.person_off_fill1,
    tile: "bg-[#F1F3F5] text-[#5F6672] dark:bg-muted dark:text-muted-foreground",
    filter: { status: "inactive" },
  },
  {
    id: "admins",
    label: "Admins",
    icon: ms.admin_panel_settings_fill1,
    tile: "bg-[#F3F0FF] text-[#7950F2] dark:bg-cat-violet-tint dark:text-cat-violet-ink",
    filter: { role: "ADMIN" },
  },
];

function tileInForce(filters: Filters): TileId | null {
  if (filters.capability) return null;
  if (!filters.role && !filters.status) return "all";
  if (!filters.role && filters.status === "active") return "active";
  if (!filters.role && filters.status === "inactive") return "deactivated";
  if (filters.role === "ADMIN" && !filters.status) return "admins";
  return null;
}

const SELF_LOCK =
  "You can't change your own role or deactivate yourself. The organization always keeps at least one active admin.";

export function UsersView({
  page,
  totals,
  currentUserId,
  filters,
}: {
  page: ManagedUserPageDto;
  totals: UserTotalsDto;
  currentUserId: string;
  filters: Filters;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const isClient = useIsClient();
  const { data, pagination } = page;
  const [pending, setPending] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  // A role change or a deactivation changes what someone can do across the
  // organization, so each asks first (audit S-14). Reactivating doesn't.
  const [confirming, setConfirming] = useState<
    { user: ManagedUserPageDto["data"][number]; change: { orgRole: OrgRoleDto } | { isActive: false } } | null
  >(null);

  function setParams(next: Record<string, string | number | undefined>) {
    const sp = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined || value === "") sp.delete(key);
      else sp.set(key, String(value));
    }
    const qs = sp.toString();
    router.push(qs ? `/admin/users?${qs}` : "/admin/users");
  }

  async function setGrant(userId: string, capability: GrantableCapability, on: boolean) {
    setPending(userId);
    try {
      await apiRequest(`/api/admin/users/${userId}/capabilities/${capability}`, {
        method: on ? "PUT" : "DELETE",
      });
      router.refresh();
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) setRefused(userId);
      toast.error(error instanceof Error ? error.message : "Could not change access.");
    } finally {
      setPending(null);
    }
  }

  async function mutate(userId: string, body: { orgRole?: OrgRoleDto; isActive?: boolean }): Promise<boolean> {
    setPending(userId);
    try {
      await apiRequest(`/api/admin/users/${userId}`, { method: "PATCH", body });
      router.refresh();
      return true;
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) setRefused(userId);
      toast.error(error instanceof Error ? error.message : "Could not update the user.");
      return false;
    } finally {
      setPending(null);
    }
  }

  const inForce = tileInForce(filters);
  const pages = Math.max(1, Math.ceil(pagination.total / pagination.pageSize));
  const from = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const to = Math.min(pagination.total, pagination.page * pagination.pageSize);
  const now = new Date();

  return (
    <div>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {TILES.map((t, i) => {
          const on = inForce === t.id;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setParams({
                  role: t.filter.role,
                  status: t.filter.status,
                  capability: undefined,
                  page: undefined,
                })
              }
              style={stagger(i, 60)}
              className={cn(
                RISE,
                "flex items-center gap-3.5 rounded-[14px] border bg-surface px-5 py-4 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 motion-reduce:transition-none",
                // Stitch's 2px border, drawn inside so the tile doesn't grow.
                on
                  ? "border-[#2F7EDA] ring-1 ring-inset ring-[#2F7EDA] dark:border-primary dark:ring-primary"
                  : "border-[#E8EAED] hover:border-[#D0D5DD] dark:border-border",
              )}
            >
              <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", t.tile)}>
                <MaterialSymbol name={t.icon} size={20} />
              </span>
              <span>
                <span className="block text-xs font-medium text-[#5F6672] dark:text-muted-foreground">
                  {t.label}
                </span>
                <span className="block text-xl font-semibold leading-[1.2] tabular-nums text-[#0B0D12] dark:text-foreground">
                  {totals[t.id].toLocaleString("en-US")}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              setParams({ q: String(fd.get("q") ?? "").trim() || undefined, page: undefined });
            }}
          >
            <SearchPill
              name="q"
              aria-label="Search name or email"
              placeholder="Search name or email…"
              defaultValue={filters.q}
              key={filters.q}
            />
          </form>
          <FilterPill
            label="Role"
            value={filters.capability || filters.role}
            options={[
              { value: "ADMIN", label: "Admin" },
              { value: "MEMBER", label: "Member" },
              ...GRANTS.map((g) => ({ value: g.capability, label: g.filter })),
            ]}
            onChange={(v) =>
              isGrant(v)
                ? setParams({ role: undefined, capability: v, page: undefined })
                : setParams({ role: v, capability: undefined, page: undefined })
            }
          />
          <FilterPill
            label="Status"
            value={filters.status}
            options={[
              { value: "active", label: "Active" },
              { value: "invited", label: "Invited" },
              { value: "inactive", label: "Deactivated" },
            ]}
            onChange={(v) => setParams({ status: v, page: undefined })}
          />
        </div>
        <InviteUserButton onInvited={() => router.refresh()} />
      </div>

      <div className={cn(LIST_CARD, "mt-4")}>
        <table className="w-full table-fixed border-collapse">
          <colgroup>
            <col className="w-[40.5%]" />
            <col className="w-[18.4%]" />
            <col className="w-[22.1%]" />
            <col />
            <col className="w-14" />
          </colgroup>
          <thead>
            <tr className={HEAD_ROW}>
              <th scope="col" className="pl-5 font-semibold">User</th>
              <th scope="col" className="font-semibold">Role</th>
              <th scope="col" className="font-semibold">Status</th>
              <th scope="col" className="font-semibold">Last login</th>
              <th scope="col" className="pr-5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={5} className="h-28 text-center text-[13px] text-[#5F6672] dark:text-muted-foreground">
                  No users match these filters.
                </td>
              </tr>
            ) : (
              data.map((user) => (
                <UserRow
                  key={user.id}
                  user={user}
                  isSelf={user.id === currentUserId}
                  busy={pending === user.id}
                  shaking={refused === user.id}
                  onShaken={() => setRefused(null)}
                  lastLogin={isClient ? lastLoginLabel(user.lastLoginAt, now) : ""}
                  onRole={(role) => setConfirming({ user, change: { orgRole: role } })}
                  onActive={(isActive) =>
                    isActive ? void mutate(user.id, { isActive }) : setConfirming({ user, change: { isActive: false } })
                  }
                  onGrant={(capability, on) => setGrant(user.id, capability, on)}
                />
              ))
            )}
          </tbody>
        </table>
        <PillPagination
          label="Users pages"
          noun="Users"
          page={pagination.page}
          pages={pages}
          from={from}
          to={to}
          total={pagination.total}
          pageSize={pagination.pageSize}
          onPage={(p) => setParams({ page: p })}
          onPageSize={(s) => setParams({ pageSize: s, page: undefined })}
          sizes={[10, 25, 50, 100]}
          caret="glyph"
          className="border-t border-[#E8EAED] px-5 dark:border-border"
        />
      </div>
      <ConfirmDialog
        open={confirming !== null}
        {...confirmCopy(confirming)}
        onConfirm={() => (confirming ? mutate(confirming.user.id, confirming.change) : Promise.resolve(true))}
        onOpenChange={(open) => !open && setConfirming(null)}
      />
    </div>
  );
}

function confirmCopy(
  c: { user: { name: string }; change: { orgRole: OrgRoleDto } | { isActive: false } } | null,
): { title: string; description: string; confirmLabel: string; tone: "danger" | "primary" } {
  const name = c?.user.name ?? "";
  if (c && "isActive" in c.change) {
    return {
      title: `Deactivate ${name}?`,
      description:
        "They can't sign in or be assigned work. Their issues, comments and time stay attributed to them, and you can reactivate them anytime.",
      confirmLabel: "Deactivate",
      tone: "danger",
    };
  }
  if (c && "orgRole" in c.change && c.change.orgRole === "ADMIN") {
    return {
      title: `Make ${name} an admin?`,
      description:
        "Admins manage the organization: its users, teams, custom fields, timesheet policy and audit log, and every project.",
      confirmLabel: "Make admin",
      tone: "primary",
    };
  }
  return {
    title: `Make ${name} a member?`,
    description: "They lose the organization's admin pages. Their project roles stay as they are.",
    confirmLabel: "Make member",
    tone: "primary",
  };
}

function UserRow({
  user,
  isSelf,
  busy,
  shaking,
  onShaken,
  lastLogin,
  onRole,
  onActive,
  onGrant,
}: {
  user: ManagedUserDto;
  isSelf: boolean;
  busy: boolean;
  shaking: boolean;
  onShaken: () => void;
  lastLogin: string;
  onRole: (role: OrgRoleDto) => void;
  onActive: (isActive: boolean) => void;
  onGrant: (capability: GrantableCapability, on: boolean) => void;
}) {
  const held = GRANTS.filter((g) => user.grantedCapabilities.includes(g.capability));
  return (
    <tr
      onAnimationEnd={onShaken}
      className={cn(
        BODY_ROW,
        "transition-opacity duration-200 motion-reduce:transition-none",
        !user.isActive && "opacity-60",
        isSelf && "bg-[#F8F9FA] dark:bg-surface-sunken",
        shaking && "motion-safe:animate-shake",
      )}
    >
      <td className="pl-5">
        <div className="flex min-w-0 items-center gap-3">
          <UserAvatar name={user.name} src={user.avatarUrl} className="size-8 text-xs font-semibold" />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-[13px] font-medium text-[#0B0D12] dark:text-foreground">
                {user.name}
              </span>
              {isSelf && (
                <span className="rounded-full bg-[#EAF3FD] px-1.5 py-px text-[11px] font-medium text-[#1C6EC9] dark:bg-accent-tint dark:text-primary-ink">
                  You
                </span>
              )}
            </div>
            <div className="truncate text-xs text-[#5F6672] dark:text-muted-foreground">{user.email}</div>
          </div>
        </div>
      </td>
      <td>
        {isSelf ? (
          <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0} aria-label={`${user.orgRole === "ADMIN" ? "Admin" : "Member"}, locked`} className="inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                <AdminPill tone={user.orgRole === "ADMIN" ? "violet" : "grey"}>
                  <MaterialSymbol name={ms.lock} size={13} />
                  {user.orgRole === "ADMIN" ? "Admin" : "Member"}
                </AdminPill>
              </span>
            </TooltipTrigger>
            <TooltipContent
              side="bottom"
              align="start"
              sideOffset={10}
              className="w-[280px] max-w-none rounded-[10px] bg-[#16181D] px-3 py-2.5 text-xs leading-[1.45] text-white shadow-[0_8px_24px_rgba(11,13,18,0.18)]"
            >
              {SELF_LOCK}
            </TooltipContent>
          </Tooltip>
          </TooltipProvider>
        ) : user.orgRole === "ADMIN" ? (
          <AdminPill tone="violet">Admin</AdminPill>
        ) : (
          <div className="flex items-center gap-2 pr-4">
            <span className="shrink-0 whitespace-nowrap text-[13px] text-[#2E3440] dark:text-foreground-soft">
              Member
            </span>
            {held.map((g) => (
              <span
                key={g.capability}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold",
                  g.chipTone,
                )}
              >
                <MaterialSymbol name={g.chipIcon} size={13} />
                {g.chip}
              </span>
            ))}
          </div>
        )}
      </td>
      <td>
        <div className="flex items-center gap-1.5">
          {user.isActive ? (
            <AdminPill tone="green">Active</AdminPill>
          ) : (
            <AdminPill tone="grey">Deactivated</AdminPill>
          )}
          {!user.hasSignedIn && <AdminPill tone="orange">Invited</AdminPill>}
        </div>
      </td>
      <td className="text-[13px] tabular-nums text-[#5F6672] dark:text-muted-foreground">
        {user.lastLoginAt ? (
          <time dateTime={user.lastLoginAt}>{lastLogin}</time>
        ) : (
          "Never"
        )}
      </td>
      <td className="pr-5 text-right">
        {!isSelf && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={busy}
                aria-label={`Actions for ${user.name}`}
                className="inline-flex size-7 items-center justify-center rounded-full text-[#5F6672] transition-colors hover:bg-[#F1F3F5] hover:text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground"
              >
                <MaterialSymbol name={ms.more_horiz} size={18} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className={cn(user.orgRole === "MEMBER" && user.isActive && "w-[300px]")}
            >
              <DropdownMenuItem
                onSelect={() => onRole(user.orgRole === "ADMIN" ? "MEMBER" : "ADMIN")}
                className="gap-2.5"
              >
                <MaterialSymbol
                  name={ms.person}
                  size={18}
                  className="text-[#5F6672] dark:text-muted-foreground"
                />
                {user.orgRole === "ADMIN" ? "Make member" : "Make admin"}
              </DropdownMenuItem>
              {/* Admins already hold every grant, and a deactivated person
                  can't be granted (14 BR-11); revoking stays possible. */}
              {user.orgRole === "MEMBER" &&
                GRANTS.map((g) => {
                  const on = held.includes(g);
                  if (!user.isActive && !on) return null;
                  return (
                    <DropdownMenuCheckboxItem
                      key={g.capability}
                      checked={on}
                      onCheckedChange={(next) => onGrant(g.capability, next === true)}
                      className="items-start gap-2.5 py-2 [&>span:first-child]:mt-0.5"
                    >
                      <span>
                        <span className="block text-[13px] font-medium leading-[1.3] text-[#0B0D12] dark:text-foreground">
                          {g.menu}
                        </span>
                        <span className="mt-0.5 block text-xs leading-[1.35] text-[#5F6672] dark:text-muted-foreground">
                          {g.hint}
                        </span>
                      </span>
                    </DropdownMenuCheckboxItem>
                  );
                })}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => onActive(!user.isActive)}
                className={user.isActive ? "text-danger-ink focus:text-danger-ink" : undefined}
              >
                {user.isActive ? "Deactivate" : "Reactivate"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </td>
    </tr>
  );
}
