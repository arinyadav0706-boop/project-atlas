"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { timesheetApi } from "@/features/timesheets/api/timesheet-api";
import { cn } from "@/shared/lib/utils";
import { DIALOG, DIALOG_TITLE, type ProjectOption } from "@/features/timesheets/components/timesheet-parts";
import { ClientPicker, type ClientChoice } from "@/features/timesheets/components/client-picker";
import { timesheetAdminApi } from "@/features/timesheets/api/timesheet-admin-api";
import type {
  ActivityOptionDto,
  ActivityPickerDto,
  TimesheetIssueOptionDto,
} from "@/features/timesheets/types/timesheet.types";

// Add row (37_timesheets BR-21, BR-22), ported from Stitch 21g and 21g2: an
// issue — suggested from what is assigned to me or already worked this week,
// or searched — or an activity, grouped by category with favourites and
// recents, then an optional project tag.

export type AddRowKind = "ISSUE" | "ACTIVITY";

const CLOSE =
  "flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
const ROW =
  "group/row flex min-h-11 items-center justify-between gap-2 rounded-xl px-2.5 transition-colors hover:bg-surface-sunken focus-within:bg-surface-sunken";
const TILE = "flex size-7 shrink-0 items-center justify-center rounded-lg";

export function AddRowDialog({
  open,
  kind,
  periodStart,
  projects,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  kind: AddRowKind;
  periodStart: string;
  projects: ProjectOption[];
  onOpenChange: (open: boolean) => void;
  onAdd: (input: { issueId?: string; activityId?: string; projectId?: string | null; clientId?: string | null }) => Promise<boolean>;
}) {
  const [q, setQ] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [issues, setIssues] = useState<{ suggested: TimesheetIssueOptionDto[]; results: TimesheetIssueOptionDto[] }>({ suggested: [], results: [] });
  const [activities, setActivities] = useState<ActivityPickerDto | null>(null);
  const [chosen, setChosen] = useState<ActivityOptionDto | null>(null);
  const [projectId, setProjectId] = useState("");
  const [client, setClient] = useState<ClientChoice | null>(null);
  // BR-24 asks for a client only once the organization has one (ADR-0084).
  const [hasClients, setHasClients] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  // Debounced search: one request per pause, not per keystroke.
  useEffect(() => {
    if (!open) return;
    const handle = setTimeout(() => {
      const request =
        kind === "ISSUE"
          ? timesheetApi.issueOptions(periodStart, q.trim()).then(setIssues)
          : timesheetApi.activityOptions(q.trim()).then(setActivities);
      request.catch((e: Error) => toast.error(e.message));
    }, 200);
    return () => clearTimeout(handle);
  }, [open, kind, q, periodStart]);

  // Asked once an activity is chosen: a client is optional on any activity
  // line when the organization has clients (37 BR-22, audit T-4), and
  // required on a client-required one.
  useEffect(() => {
    if (!chosen || hasClients !== null) return;
    timesheetAdminApi
      .clientOptions("")
      .then((list) => setHasClients(list.length > 0))
      .catch(() => setHasClients(true));
  }, [chosen, hasClients]);
  const needsClient = Boolean(chosen?.requiresClient) && hasClients !== false;
  const offersClient = needsClient || (Boolean(chosen) && hasClients === true);

  async function add(input: { issueId?: string; activityId?: string; projectId?: string | null; clientId?: string | null }) {
    setBusy(true);
    const ok = await onAdd(input);
    setBusy(false);
    if (ok) onOpenChange(false);
  }

  async function toggleFavourite(a: ActivityOptionDto) {
    try {
      await timesheetApi.setFavourite(a.id, !a.favourite);
      setActivities(await timesheetApi.activityOptions(q.trim()));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const issueList = q.trim() ? issues.results : issues.suggested;
  const categoryOf = new Map((activities?.categories ?? []).map((c) => [c.id, c.name]));
  const title = kind === "ISSUE" ? "Add an issue" : "Add an activity";
  const project = projects.find((p) => p.id === projectId);

  if (chosen) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          closeButton={false}
          overlayClassName="bg-[rgba(22,24,29,0.24)]"
          className={cn(DIALOG, "w-[480px] gap-5 shadow-[0_20px_50px_rgba(16,24,40,0.16)]")}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <button type="button" aria-label="Back" onClick={() => setChosen(null)} className={cn(CLOSE, "text-foreground-soft")}>
                <MaterialSymbol name={ms.arrow_back} size={20} />
              </button>
              <DialogTitle className={DIALOG_TITLE}>{title}</DialogTitle>
            </div>
            <DialogClose aria-label="Close" className={CLOSE}>
              <MaterialSymbol name={ms.close} size={20} />
            </DialogClose>
          </div>
          <DialogDescription className="mt-0 text-[13px] leading-normal text-muted-foreground">
            <strong className="font-semibold text-foreground">{chosen.name}</strong>
            {needsClient
              ? chosen.requiresProject
                ? " — choose the client and the project."
                : " — choose the client; tag a project if it was for one."
              : chosen.requiresProject
                ? " needs a project."
                : " — tag a project if it was for one (optional)."}
          </DialogDescription>
          <div className="flex flex-col gap-2">
            <label htmlFor="ts-add-project" className="text-[12px] font-semibold text-foreground-soft">
              Project{" "}
              {!chosen.requiresProject && <span className="font-normal text-muted-foreground">(optional)</span>}
            </label>
            <div className="relative flex h-10 items-center justify-between rounded-full border border-line bg-background pl-2 pr-3 focus-within:ring-2 focus-within:ring-brand">
              <div className="flex min-w-0 items-center gap-2">
                {project ? (
                  <>
                    <span className="rounded-full bg-accent-tint px-2 py-[3px] font-mono text-[11px] font-semibold text-[#266DC9] dark:text-primary-ink">
                      {project.key}
                    </span>
                    <span className="truncate text-[13px] font-medium text-foreground">{project.name}</span>
                  </>
                ) : (
                  <span className="pl-2 text-[13px] text-muted-foreground">No project</span>
                )}
              </div>
              {/* A native select under the pill keeps the keyboard and screen
                  reader behaviour of a real control. */}
              <select
                id="ts-add-project"
                className="absolute inset-0 cursor-pointer rounded-full opacity-0"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
              >
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {project ? (
                <button
                  type="button"
                  aria-label="Clear project"
                  onClick={() => setProjectId("")}
                  className="relative z-10 flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <MaterialSymbol name={ms.close} size={16} />
                </button>
              ) : (
                <MaterialSymbol name={ms.expand_more} size={18} className="pointer-events-none text-muted-foreground" />
              )}
            </div>
          </div>
          {offersClient && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <label htmlFor="ts-add-client" className="text-[12px] font-semibold text-foreground-soft">
                  Client{needsClient ? "" : " (optional)"}
                </label>
                {/* Stitch's #C0392B on #FDECEA is 4.6:1, so it stays. */}
                {needsClient && (
                  <span className="rounded-full bg-[#FDECEA] px-2 py-0.5 text-[11px] font-semibold text-[#C0392B] dark:bg-danger-tint dark:text-danger-text">
                    Required
                  </span>
                )}
              </div>
              <ClientPicker id="ts-add-client" value={client} onChange={setClient} allowNone={!needsClient} />
            </div>
          )}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setChosen(null)}
              className="h-[38px] rounded-full border border-line bg-background px-4 text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              Back
            </button>
            <button
              type="button"
              disabled={busy || (chosen.requiresProject && !projectId) || (needsClient && !client)}
              onClick={() => void add({ activityId: chosen.id, projectId: projectId || null, clientId: client?.id ?? null })}
              className="h-[38px] rounded-full bg-eagle px-[18px] text-[13px] font-semibold text-white transition-colors hover:bg-eagle-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Add row
            </button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeButton={false}
        overlayClassName="bg-[rgba(16,24,40,0.24)]"
        className={cn(DIALOG, "w-[520px]")}
        // Radix would focus the × first; the search is what people type into.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          searchRef.current?.focus();
        }}
      >
        <div className="flex items-center justify-between">
          <DialogTitle className={DIALOG_TITLE}>{title}</DialogTitle>
          <DialogClose aria-label="Close" className={cn(CLOSE, "text-[20px] leading-none")}>
            ×
          </DialogClose>
        </div>
        <DialogDescription className="sr-only">
          {kind === "ISSUE"
            ? "Issues assigned to you, or that you worked on this week, come first."
            : "Meetings, client calls, HR and other work that isn't an issue."}
        </DialogDescription>
        <div className="relative flex w-full items-center">
          <MaterialSymbol name={ms.search} size={18} className="pointer-events-none absolute left-3.5 text-muted-foreground" />
          <input
            ref={searchRef}
            aria-label={kind === "ISSUE" ? "Search issues by key or title" : "Search activities"}
            placeholder={kind === "ISSUE" ? "Search by key or title…" : "Search activities…"}
            className="h-10 w-full rounded-full border border-line bg-surface-sunken pl-10 pr-4 text-[13px] text-foreground outline-none placeholder:text-[#707782] focus-visible:ring-2 focus-visible:ring-brand dark:placeholder:text-muted-foreground"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="-mx-1 max-h-[min(560px,calc(100vh-300px))] overflow-y-auto px-1">
          {kind === "ISSUE" ? (
            issueList.length === 0 ? (
              <p className="px-2 py-6 text-center text-[13px] text-muted-foreground">
                {q.trim() ? "No issues match." : "Nothing assigned to you yet — search for an issue."}
              </p>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {issueList.map((i) => (
                  <li key={i.id} className={ROW}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void add({ issueId: i.id })}
                      className="flex min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left focus-visible:outline-none"
                    >
                      <span aria-hidden className={cn(TILE, "bg-accent-tint text-brand")}>
                        <MaterialSymbol name={ms.check_box_fill1} size={16} />
                      </span>
                      <span className="min-w-0">
                        <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-foreground">
                          <span className="shrink-0 font-mono text-[12px] font-normal text-muted-foreground">{i.key}</span>
                          <span className="truncate">{i.title}</span>
                        </span>
                        <span className="block truncate text-[12px] text-muted-foreground">
                          {i.projectName}
                          {i.reason === "ASSIGNED" ? " · assigned to you" : i.reason === "WORKED_THIS_PERIOD" ? " · worked this week" : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : !activities ? (
            <p className="px-2 py-6 text-center text-[13px] text-muted-foreground">Loading…</p>
          ) : (
            <div className="flex flex-col gap-3.5">
              {!q.trim() && activities.favourites.length > 0 && (
                <ActivityGroup title="Favourites" items={activities.favourites} categoryOf={categoryOf} onPick={setChosen} onStar={toggleFavourite} />
              )}
              {!q.trim() && activities.recents.length > 0 && (
                <ActivityGroup title="Recent" items={activities.recents} categoryOf={categoryOf} onPick={setChosen} onStar={toggleFavourite} />
              )}
              {activities.categories.map((c) => (
                <ActivityGroup key={c.id} title={c.name} items={c.activities} categoryOf={categoryOf} onPick={setChosen} onStar={toggleFavourite} />
              ))}
              {activities.categories.length === 0 && (
                <p className="px-2 py-6 text-center text-[13px] text-muted-foreground">No activities match.</p>
              )}
            </div>
          )}
        </div>
        <div className="flex justify-end pt-1">
          <DialogClose className="h-9 rounded-full border border-line bg-transparent px-4 text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
            Cancel
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ActivityGroup({
  title,
  items,
  categoryOf,
  onPick,
  onStar,
}: {
  title: string;
  items: ActivityOptionDto[];
  categoryOf: Map<string, string>;
  onPick: (a: ActivityOptionDto) => void;
  onStar: (a: ActivityOptionDto) => void;
}) {
  return (
    <section className="flex flex-col gap-0.5">
      <h3 className="px-2 pb-0.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">{title}</h3>
      <ul className="flex flex-col gap-0.5">
        {items.map((a) => {
          const required = [a.requiresProject && "project", a.notesRequired && "note"].filter(Boolean).join(" · ");
          return (
            <li key={`${title}-${a.id}`} className={ROW}>
              <button
                type="button"
                onClick={() => onPick(a)}
                className="flex h-11 min-w-0 flex-1 items-center gap-2.5 text-left focus-visible:outline-none"
              >
                <span aria-hidden className={cn(TILE, "bg-warning-tint text-[#EF6200] dark:text-[#FF9F5A]")}>
                  <MaterialSymbol name={categoryOf.get(a.categoryId) === "Internal" ? ms.work_outline_fill1 : ms.group_fill1} size={16} />
                </span>
                <span className="truncate text-[13px] font-medium text-foreground">{a.name}</span>
                {required && (
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {required} required
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-label={a.favourite ? `Remove ${a.name} from favourites` : `Add ${a.name} to favourites`}
                aria-pressed={a.favourite}
                onClick={() => onStar(a)}
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                  // Stitch's #F59E0B and #9AA0A6 stars, darkened to pass 3:1 (UI-48).
                  a.favourite ? "text-[#C98000] dark:text-[#F5B400]" : "text-[#8C9197] dark:text-muted-foreground",
                )}
              >
                <MaterialSymbol name={a.favourite ? ms.star_fill1 : ms.star} size={18} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
