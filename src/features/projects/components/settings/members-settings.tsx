"use client";

import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { usePagination } from "@/shared/hooks/use-pagination";
import { useOpenedOnce } from "@/shared/hooks/use-opened-once";
import { preload, preloadWhenIdle } from "@/shared/lib/preload";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { cn } from "@/shared/lib/utils";
import type { ProjectDto, ProjectMemberDto } from "@/features/projects/types/project.types";
import {
  usePreloadPersonPicker,
  warmPersonPicker,
} from "@/features/people/components/lazy-person-picker";
import {
  CardHeader,
  ICON_BUTTON,
  INK,
  MUTED,
  PillSelect,
  PRIMARY_BUTTON,
  SettingsCard,
  TABLE_HEAD,
} from "@/shared/components/settings/settings-parts";

// Stitch 22b (lead), 22g (everyone else) and 22h (Add a member).

type Role = ProjectMemberDto["role"];

const ROLE_LABEL: Record<Role, string> = { LEAD: "Lead", MEMBER: "Member", VIEWER: "Viewer" };

// Lead's #2F7EDA words are 3.7:1 on #EAF3FD; #1C6EC9 is the nearest that passes.
const ROLE_PILL: Record<Role, string> = {
  LEAD: "bg-[#EAF3FD] font-semibold text-[#1C6EC9] dark:bg-accent-tint dark:text-primary-ink",
  MEMBER: "bg-[#F1F3F5] font-medium text-[#2E3440] dark:bg-muted dark:text-foreground-soft",
  VIEWER:
    "border border-[#E8EAED] bg-surface font-medium text-[#2E3440] dark:border-border dark:text-foreground-soft",
};

const SEARCH_FROM = 5;

// Add a member opens only on a click, so it loads apart from the page
// (PERF-21, UX-31): when the page is idle, or when the pointer or focus
// reaches its button, and stays mounted from its first opening.
const loadAddMember = () => import("@/features/projects/components/settings/add-member-dialog");
const AddMemberDialog = lazy(() => loadAddMember().then((m) => ({ default: m.AddMemberDialog })));

function warmAddMember() {
  warmPersonPicker();
  preload(loadAddMember).catch(() => {
    // Opening the dialog retries the import.
  });
}

export function MembersSettings({
  project,
  members,
  currentUserId,
  canInvite,
}: {
  project: ProjectDto;
  members: ProjectMemberDto[];
  currentUserId: string;
  /** May invite new people (Admin → Users); offered when a search finds no one. */
  canInvite: boolean;
}) {
  const router = useRouter();
  usePreloadPersonPicker();
  const canEdit = project.myRole === "LEAD" && project.status !== "ARCHIVED";
  const [removeTarget, setRemoveTarget] = useState<ProjectMemberDto | null>(null);
  const [removing, setRemoving] = useState(false);
  const [adding, setAdding] = useState(false);
  const addingMounted = useOpenedOnce(adding);
  useEffect(() => (canEdit ? preloadWhenIdle(loadAddMember) : undefined), [canEdit]);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return members;
    return members.filter(
      (m) => m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),
    );
  }, [members, query]);

  const { paginatedItems, currentPage, totalPages, pageSize, startIndex, endIndex, setPage, setPageSize } =
    usePagination({ items: filtered, initialPageSize: 25, itemLabel: "members", resetDeps: [query] });

  async function changeRole(member: ProjectMemberDto, role: Role) {
    try {
      await apiRequest(`/api/projects/${project.id}/members/${member.id}`, {
        method: "PATCH",
        body: { role },
      });
      toast.success(`${member.name} is now ${role.toLowerCase()}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Change failed.");
    } finally {
      router.refresh();
    }
  }

  async function confirmRemove() {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      await apiRequest(`/api/projects/${project.id}/members/${removeTarget.id}`, {
        method: "DELETE",
      });
      toast.success(`${removeTarget.name} removed from the project`);
      setRemoveTarget(null);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Remove failed.");
    } finally {
      setRemoving(false);
    }
  }

  const cell = "px-3";

  return (
    <SettingsCard>
      <CardHeader
        icon={ms.group}
        tile="bg-[#F3E8FF] text-[#7C3AED] dark:bg-cat-violet-tint dark:text-cat-violet-ink"
        title="Members"
        description="Who can see and work on this project."
        className={canEdit ? undefined : "mb-4"}
        action={
          canEdit ? (
            <button
              type="button"
              className={PRIMARY_BUTTON}
              onClick={() => setAdding(true)}
              onPointerEnter={warmAddMember}
              onFocus={warmAddMember}
            >
              + Add member
            </button>
          ) : undefined
        }
      />

      {members.length > SEARCH_FROM && (
        <div className="relative mb-4 w-80 max-w-full">
          <MaterialSymbol
            name={ms.search}
            size={18}
            className={cn("pointer-events-none absolute left-3 top-1/2 -translate-y-1/2", MUTED)}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search members…"
            aria-label="Search members"
            className="h-9 w-full rounded-full border border-[#E8EAED] bg-surface pl-9 pr-3.5 text-[13px] text-[#0B0D12] placeholder:text-[#5F6672] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/40 dark:border-border dark:text-foreground dark:placeholder:text-muted-foreground"
          />
        </div>
      )}

      <div className="border-y border-[#E8EAED] dark:border-border">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-[#E8EAED] dark:border-border">
              <th className={cn(TABLE_HEAD, "py-2.5 pl-0 pr-3 text-left")}>Name</th>
              <th className={cn(TABLE_HEAD, cell, "py-2.5 text-left")}>Email</th>
              <th className={cn(TABLE_HEAD, cell, "py-2.5 text-left")}>Role</th>
              {canEdit && (
                <th className="w-11 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {paginatedItems.map((member) => (
              <tr
                key={member.id}
                className="h-14 border-b border-[#E8EAED] last:border-b-0 dark:border-border"
              >
                <td className="py-0 pl-0 pr-3">
                  <div className="flex items-center gap-2.5">
                    <UserAvatar
                      name={member.name}
                      src={member.avatarUrl}
                      own={member.userId === currentUserId}
                      className="size-8 text-xs"
                    />
                    <span className={cn("text-[13px] font-medium", INK)}>{member.name}</span>
                    {member.userId === currentUserId && (
                      <span className="rounded-full bg-[#F1F3F5] px-2 py-0.5 text-[11px] font-semibold text-[#5F6672] dark:bg-muted dark:text-muted-foreground">
                        You
                      </span>
                    )}
                  </div>
                </td>
                <td className={cn(cell, "text-[13px]", MUTED)}>{member.email}</td>
                <td className={cell}>
                  {canEdit ? (
                    <PillSelect
                      value={member.role}
                      onChange={(e) => void changeRole(member, e.target.value as Role)}
                      aria-label={`Role of ${member.name}`}
                      selectClassName={cn("h-7 pl-2.5 pr-[26px] text-xs w-auto [field-sizing:content]", ROLE_PILL[member.role])}
                      iconClassName={cn(
                        "right-2",
                        member.role === "LEAD"
                          ? "text-[#1C6EC9] dark:text-primary-ink"
                          : "text-[#2E3440] dark:text-foreground-soft",
                      )}
                    >
                      <option value="LEAD">Lead</option>
                      <option value="MEMBER">Member</option>
                      <option value="VIEWER">Viewer</option>
                    </PillSelect>
                  ) : (
                    <span
                      className={cn(
                        "inline-flex h-7 items-center rounded-full px-2.5 text-xs",
                        ROLE_PILL[member.role],
                      )}
                    >
                      {ROLE_LABEL[member.role]}
                    </span>
                  )}
                </td>
                {canEdit && (
                  <td className="p-0 text-right">
                    <button
                      type="button"
                      onClick={() => setRemoveTarget(member)}
                      aria-label={`Remove ${member.name}`}
                      title="Remove member"
                      className={cn(ICON_BUTTON, "size-8 rounded-lg hover:bg-danger-tint hover:text-[#C2413F] dark:hover:text-danger-text")}
                    >
                      <MaterialSymbol name={ms.delete} size={18} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={4} className={cn("py-6 text-center text-xs", MUTED)}>
                  No members match &ldquo;{query}&rdquo;.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <PillPagination
        label="Members pages"
        noun="Members"
        page={currentPage}
        pages={totalPages}
        from={filtered.length === 0 ? 0 : startIndex + 1}
        to={endIndex}
        total={filtered.length}
        pageSize={pageSize}
        onPage={setPage}
        onPageSize={setPageSize}
        sizes={[25, 50, 100]}
        className="mt-4 min-h-0 px-0 py-0 text-xs"
      />

      {canEdit && addingMounted && (
        <Suspense fallback={null}>
          <AddMemberDialog projectId={project.id} canInvite={canInvite} open={adding} onOpenChange={setAdding} />
        </Suspense>
      )}

      <Dialog open={removeTarget !== null} onOpenChange={(open) => !open && setRemoveTarget(null)}>
        <DialogContent
          closeButton={false}
          overlayClassName="bg-[rgba(16,24,40,0.24)]"
          className="max-w-[480px] rounded-[28px] border-0 bg-surface p-6 shadow-[0_24px_48px_rgba(16,24,40,0.16)]"
        >
          <DialogTitle className={cn("mb-2 text-lg font-semibold tracking-normal", INK)}>
            Remove {removeTarget?.name}?
          </DialogTitle>
          <DialogDescription className={cn("mb-6 mt-0 text-[13px] leading-[1.55]", MUTED)}>
            They lose access to this project&apos;s issues and board. Their past work and
            comments stay attributed to them, and a lead can add them back anytime.
          </DialogDescription>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setRemoveTarget(null)}
              disabled={removing}
              className="h-9 rounded-full px-4 text-[13px] font-medium text-[#2E3440] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-foreground-soft dark:hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmRemove}
              disabled={removing}
              className="h-9 rounded-full bg-[#C55051] px-[18px] text-[13px] font-semibold text-white hover:bg-[#B4413F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {removing ? "Removing…" : "Remove member"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </SettingsCard>
  );
}
