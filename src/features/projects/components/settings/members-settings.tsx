"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { usePagination } from "@/shared/hooks/use-pagination";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { cn } from "@/shared/lib/utils";
import type { ProjectDto, ProjectMemberDto } from "@/features/projects/types/project.types";
import {
  addProjectMemberSchema,
  type AddProjectMemberInput,
} from "@/features/projects/validation/project.schemas";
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

export function MembersSettings({
  project,
  members,
  currentUserId,
}: {
  project: ProjectDto;
  members: ProjectMemberDto[];
  currentUserId: string;
}) {
  const router = useRouter();
  const canEdit = project.myRole === "LEAD" && project.status !== "ARCHIVED";
  const [removeTarget, setRemoveTarget] = useState<ProjectMemberDto | null>(null);
  const [removing, setRemoving] = useState(false);
  const [adding, setAdding] = useState(false);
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
        icon="group"
        tile="bg-[#F3E8FF] text-[#7C3AED] dark:bg-cat-violet-tint dark:text-cat-violet-ink"
        title="Members"
        description="Who can see and work on this project."
        className={canEdit ? undefined : "mb-4"}
        action={
          canEdit ? (
            <button type="button" className={PRIMARY_BUTTON} onClick={() => setAdding(true)}>
              + Add member
            </button>
          ) : undefined
        }
      />

      {members.length > SEARCH_FROM && (
        <div className="relative mb-4 w-80 max-w-full">
          <MaterialSymbol
            name="search"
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
                      <MaterialSymbol name="delete" size={18} />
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

      {canEdit && <AddMemberDialog projectId={project.id} open={adding} onOpenChange={setAdding} />}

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

const ROLE_CHOICES: { value: Role; label: string }[] = [
  { value: "MEMBER", label: "Member — creates and edits issues" },
  { value: "LEAD", label: "Lead — manages the project" },
  { value: "VIEWER", label: "Viewer — read-only" },
];

// Stitch 22h. The role is three radio cards rather than a menu: all three fit,
// and each says what the role can do.
function AddMemberDialog({
  projectId,
  open,
  onOpenChange,
}: {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const form = useForm<AddProjectMemberInput>({
    resolver: zodResolver(addProjectMemberSchema),
    defaultValues: { email: "", role: "MEMBER" },
  });
  const role = form.watch("role");

  async function onSubmit(input: AddProjectMemberInput) {
    setSubmitting(true);
    try {
      await apiRequest(`/api/projects/${projectId}/members`, { method: "POST", body: input });
      toast.success("Member added");
      onOpenChange(false);
      form.reset();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add member.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeButton={false}
        overlayClassName="bg-[rgba(22,24,29,0.24)]"
        className="max-w-[480px] rounded-[28px] border-0 bg-surface p-7 shadow-[0_20px_48px_rgba(16,24,40,0.16)]"
      >
        <div className="flex items-center justify-between">
          <DialogTitle className="text-xl font-semibold tracking-normal text-[#16181D] dark:text-foreground">
            Add a member
          </DialogTitle>
          <DialogClose
            aria-label="Close"
            className="flex items-center justify-center rounded-full p-1 text-xl leading-none text-[#6B6D7C] hover:text-[#16181D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground dark:hover:text-foreground"
          >
            ×
          </DialogClose>
        </div>
        <DialogDescription className="mt-1.5 text-[13px] leading-[18px] text-[#6B6D7C] dark:text-muted-foreground">
          They must already have an EAGLES account (signed in at least once, or invited by an
          admin).
        </DialogDescription>
        <form onSubmit={form.handleSubmit(onSubmit)}>
          <div className="mt-5">
            <label
              htmlFor="member-email"
              className="mb-1.5 block text-[13px] font-medium text-[#16181D] dark:text-foreground"
            >
              Email
            </label>
            <input
              id="member-email"
              type="email"
              placeholder="colleague@company.com"
              autoFocus
              aria-invalid={Boolean(form.formState.errors.email)}
              className="h-10 w-full rounded-full border border-[#E3E5E9] bg-surface px-3.5 text-sm text-[#16181D] placeholder:text-[#6B6D7C] focus-visible:border-[#276ECA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground dark:placeholder:text-muted-foreground"
              {...form.register("email")}
            />
            {form.formState.errors.email && (
              <p role="alert" className="mt-1.5 text-xs text-danger-text">
                {form.formState.errors.email.message}
              </p>
            )}
          </div>
          <fieldset className="mt-4">
            <legend className="mb-2 block text-[13px] font-medium text-[#16181D] dark:text-foreground">
              Role
            </legend>
            <div className="flex flex-col gap-2">
              {ROLE_CHOICES.map((choice) => {
                const on = role === choice.value;
                return (
                  <label
                    key={choice.value}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-[14px] px-3.5 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus",
                      on
                        ? "border-[1.5px] border-[#276ECA] bg-[#F8FBFF] dark:border-primary-ink dark:bg-accent-tint"
                        : "border border-[#E3E5E9] bg-surface hover:bg-[#F8F9FA] dark:border-border dark:hover:bg-muted",
                    )}
                  >
                    <input
                      type="radio"
                      name="member-role"
                      value={choice.value}
                      checked={on}
                      onChange={() => form.setValue("role", choice.value)}
                      className="sr-only"
                    />
                    {/* Stitch's unselected ring is #D2D6DB (1.5:1); #91959A is the
                        nearest grey a control's edge can be seen at (3:1). */}
                    <span
                      aria-hidden
                      className={cn(
                        "size-4 shrink-0 rounded-full bg-surface",
                        on
                          ? "border-[5px] border-[#276ECA] dark:border-primary-ink"
                          : "border-[1.5px] border-[#91959A] dark:border-muted-foreground",
                      )}
                    />
                    <span
                      className={cn(
                        "text-sm text-[#16181D] dark:text-foreground",
                        on && "font-medium",
                      )}
                    >
                      {choice.label}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="mt-6 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
              className="h-10 rounded-full px-4 text-sm font-medium text-[#555663] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-foreground-soft dark:hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 rounded-full bg-[#276ECA] px-[18px] text-sm font-medium text-white hover:bg-[#1F63B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {submitting ? "Adding…" : "Add member"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
