"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { cn } from "@/shared/lib/utils";
import type { ProjectMemberDto } from "@/features/projects/types/project.types";
import { LazyPersonPicker } from "@/features/people/components/lazy-person-picker";
import {
  escapeClearsSearch,
  looksLikeEmail,
  namesSummary,
  projectMemberReason,
} from "@/features/people/lib/person-picker";
import type { PersonDto } from "@/features/people/types/people.types";

type Role = ProjectMemberDto["role"];

const ROLE_CHOICES: { value: Role; label: string }[] = [
  { value: "MEMBER", label: "Member — creates and edits issues" },
  { value: "LEAD", label: "Lead — manages the project" },
  { value: "VIEWER", label: "Viewer — read-only" },
];

// Stitch 22h, with the Email box replaced by the person picker (03_projects
// BR-6a, ADR-0101). Several people can be picked; the role applies to all of
// them. The role is three radio cards rather than a menu: all three fit, and
// each says what the role can do.
export function AddMemberDialog({
  projectId,
  canInvite,
  open,
  onOpenChange,
}: {
  projectId: string;
  canInvite: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<PersonDto[]>([]);
  const [role, setRole] = useState<Role>("MEMBER");
  const [refused, setRefused] = useState<{ name: string; message: string }[]>([]);
  const [submitting, setSubmitting] = useState(false);

  function setOpen(next: boolean) {
    // Mid-submit the loop below still owns `picked`; closing would drop the
    // people not sent yet and hide which of them were refused.
    if (!next && submitting) return;
    if (!next) {
      setPicked([]);
      setRole("MEMBER");
      setRefused([]);
    }
    onOpenChange(next);
  }

  // One request per person, in turn, through the unchanged add endpoint, so
  // each still gets every server check and its own audit row (UX-30).
  async function submit(event: React.SubmitEvent) {
    event.preventDefault();
    if (picked.length === 0) return;
    setSubmitting(true);
    const added: string[] = [];
    const kept: PersonDto[] = [];
    const reasons: { name: string; message: string }[] = [];
    for (const person of picked) {
      try {
        await apiRequest(`/api/projects/${projectId}/members`, {
          method: "POST",
          body: { email: person.email, role },
        });
        added.push(person.name);
      } catch (error) {
        kept.push(person);
        reasons.push({
          name: person.name,
          message: error instanceof Error ? error.message : "Could not add member.",
        });
      }
    }
    setSubmitting(false);
    if (added.length > 0) {
      toast.success(added.length === 1 ? "Member added" : `${namesSummary(added)} added`);
      router.refresh();
    }
    if (reasons.length === 0) {
      setOpen(false);
    } else {
      setPicked(kept);
      setRefused(reasons);
    }
  }

  const count = picked.length;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        closeButton={false}
        onEscapeKeyDown={(event) => escapeClearsSearch(event.target) && event.preventDefault()}
        overlayClassName="bg-[rgba(22,24,29,0.24)]"
        className="max-w-[520px] rounded-[28px] border-0 bg-surface p-7 shadow-[0_20px_48px_rgba(16,24,40,0.16)]"
      >
        <div className="flex items-center justify-between">
          <DialogTitle className="text-xl font-semibold tracking-normal text-[#16181D] dark:text-foreground">
            Add a member
          </DialogTitle>
          <DialogClose
            aria-label="Close"
            disabled={submitting}
            className="flex items-center justify-center rounded-full p-1 text-xl leading-none text-[#6B6D7C] hover:text-[#16181D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground dark:hover:text-foreground"
          >
            ×
          </DialogClose>
        </div>
        <DialogDescription className="mt-1.5 text-[13px] leading-[18px] text-[#6B6D7C] dark:text-muted-foreground">
          Pick people from your organization — search by name or email. You can add several at
          once.
        </DialogDescription>
        <form onSubmit={submit}>
          <div className="mt-5">
            <span className="mb-1.5 block text-[13px] font-medium text-[#16181D] dark:text-foreground">
              People
            </span>
            <LazyPersonPicker
              label="Search people to add"
              multiple
              autoFocus
              disabled={submitting}
              projectId={projectId}
              selected={picked}
              onPick={(person) => {
                setPicked((current) => [...current, person]);
                setRefused([]);
              }}
              onRemove={(person) => setPicked((current) => current.filter((p) => p.id !== person.id))}
              unavailable={projectMemberReason}
              noMatch={(query) => <NoMatchHelp query={query} canInvite={canInvite} />}
            />
            {refused.length > 0 && (
              <ul role="alert" className="mt-2 flex flex-col gap-0.5 text-xs text-danger-text">
                {refused.map((r) => (
                  <li key={r.name}>
                    {r.name}: {r.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <fieldset className="mt-4">
            <legend className="mb-2 block text-[13px] font-medium text-[#16181D] dark:text-foreground">
              Role{count > 1 ? ` for all ${count}` : ""}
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
                      onChange={() => setRole(choice.value)}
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
              onClick={() => setOpen(false)}
              disabled={submitting}
              className="h-10 rounded-full px-4 text-sm font-medium text-[#555663] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-foreground-soft dark:hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || count === 0}
              className="h-10 rounded-full bg-[#276ECA] px-[18px] text-sm font-medium text-white hover:bg-[#1F63B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {submitting ? "Adding…" : count > 1 ? `Add ${count} people` : "Add member"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// A full address that matches no one is someone without an account yet: the
// guidance the Email box used to give, and the way to invite for an admin.
function NoMatchHelp({ query, canInvite }: { query: string; canInvite: boolean }) {
  if (!looksLikeEmail(query)) {
    return (
      <p className="text-xs text-[#5F6672] dark:text-muted-foreground">
        Try part of their name, or their work email.
      </p>
    );
  }
  return (
    <>
      <p className="max-w-[340px] text-xs leading-[17px] text-[#5F6672] dark:text-muted-foreground">
        They must already have an EAGLES account (signed in at least once, or invited by an
        admin).
      </p>
      {canInvite && (
        <Link
          href="/admin/users"
          className="mt-1 rounded text-xs font-semibold text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink"
        >
          Invite them on Admin → Users
        </Link>
      )}
    </>
  );
}
