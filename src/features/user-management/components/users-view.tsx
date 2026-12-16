"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest, ApiRequestError } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { PillSelect, RISE, stagger } from "@/shared/components/settings/settings-parts";
import {
  AdminPill,
  BODY_ROW,
  HEAD_ROW,
  LIST_CARD,
  SearchPill,
} from "@/features/admin/components/admin-parts";
import { useIsClient } from "@/features/timesheets/hooks/use-is-client";
import { lastLoginLabel } from "@/features/user-management/lib/last-login";
import { InviteUserDialog } from "./invite-user-dialog";
import type {
  ManagedUserDto,
  ManagedUserPageDto,
  OrgRoleDto,
  UserTotalsDto,
} from "@/features/user-management/types/user-management.types";

type Filters = { q: string; role: string; status: string };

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
    icon: "group:fill=1",
    tile: "bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink",
    filter: {},
  },
  {
    id: "active",
    label: "Active",
    icon: "check_circle:fill=1",
    tile: "bg-[#EBFBEE] text-[#40C057] dark:bg-success-tint dark:text-success-ink",
    filter: { status: "active" },
  },
  {
    id: "deactivated",
    label: "Deactivated",
    icon: "person_off:fill=1",
    tile: "bg-[#F1F3F5] text-[#5F6672] dark:bg-muted dark:text-muted-foreground",
    filter: { status: "inactive" },
  },
  {
    id: "admins",
    label: "Admins",
    icon: "admin_panel_settings:fill=1",
    tile: "bg-[#F3F0FF] text-[#7950F2] dark:bg-cat-violet-tint dark:text-cat-violet-ink",
    filter: { role: "ADMIN" },
  },
];

function tileInForce(filters: Filters): TileId | null {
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

  function setParams(next: Record<string, string | number | undefined>) {
    const sp = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined || value === "") sp.delete(key);
      else sp.set(key, String(value));
    }
    const qs = sp.toString();
    router.push(qs ? `/admin/users?${qs}` : "/admin/users");
  }

  async function mutate(userId: string, body: { orgRole?: OrgRoleDto; isActive?: boolean }) {
    setPending(userId);
    try {
      await apiRequest(`/api/admin/users/${userId}`, { method: "PATCH", body });
      router.refresh();
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) setRefused(userId);
      toast.error(error instanceof Error ? error.message : "Could not update the user.");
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
                setParams({ role: t.filter.role, status: t.filter.status, page: undefined })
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
            value={filters.role}
            options={[
              { value: "ADMIN", label: "Admin" },
              { value: "MEMBER", label: "Member" },
            ]}
            onChange={(v) => setParams({ role: v, page: undefined })}
          />
          <FilterPill
            label="Status"
            value={filters.status}
            options={[
              { value: "active", label: "Active" },
              { value: "inactive", label: "Deactivated" },
            ]}
            onChange={(v) => setParams({ status: v, page: undefined })}
          />
        </div>
        <InviteUserDialog onInvited={() => router.refresh()} />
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
                  onRole={(role) => mutate(user.id, { orgRole: role })}
                  onActive={(isActive) => mutate(user.id, { isActive })}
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
    </div>
  );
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
}: {
  user: ManagedUserDto;
  isSelf: boolean;
  busy: boolean;
  shaking: boolean;
  onShaken: () => void;
  lastLogin: string;
  onRole: (role: OrgRoleDto) => void;
  onActive: (isActive: boolean) => void;
}) {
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
                  <MaterialSymbol name="lock" size={13} />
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
          <span className="text-[13px] text-[#2E3440] dark:text-foreground-soft">Member</span>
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
                <MaterialSymbol name="more_horiz" size={18} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onRole(user.orgRole === "ADMIN" ? "MEMBER" : "ADMIN")}>
                {user.orgRole === "ADMIN" ? "Make member" : "Make admin"}
              </DropdownMenuItem>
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

// "Role: All ▾" — a native select under Stitch's pill, so the choice keeps the
// platform's keyboard and screen-reader behaviour.
function FilterPill({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <PillSelect
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      icon="arrow_drop_down"
      iconClassName="right-3 text-[#5F6672] dark:text-muted-foreground"
      selectClassName="h-[34px] border border-[#E8EAED] bg-surface pl-3.5 pr-8 text-[13px] font-medium text-[#2E3440] hover:bg-[#F8F9FA] dark:border-border dark:text-foreground-soft dark:hover:bg-muted"
    >
      <option value="">{label}: All</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {label}: {o.label}
        </option>
      ))}
    </PillSelect>
  );
}
