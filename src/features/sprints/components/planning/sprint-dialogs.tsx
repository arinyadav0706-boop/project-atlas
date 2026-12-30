"use client";

import { useState } from "react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { TypeIcon, statusPillClass } from "@/features/issues/components/issue-list-parts";
import { StatusBar, StatusLegend } from "./status-bar";
import {
  daysUntil,
  endAfterWeeks,
  fromDayInput,
  sprintRange,
  toDayInput,
  todayInput,
  weeksBetween,
} from "./sprint-dates";
import type {
  SprintIssuePageDto,
  SprintWithProgressDto,
} from "@/features/sprints/types/sprint.types";

// The sprint lifecycle dialogs (07_sprint BR-2/3/8/9, BR-14/15), drawn from
// Stitch 09a/09b/09c. All are controlled: the sprint card's buttons and "⋯"
// menu open them. Each write ends in `onChanged`, which refreshes the page —
// lifecycle changes are rare, and a refresh keeps every count honest.

const NUMBERS = new Intl.NumberFormat("en-US");

const LABEL = "text-[13px] font-medium text-foreground-soft";
const INPUT =
  "h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-eagle focus:outline-none";
const TEXTAREA =
  "h-[72px] w-full resize-none rounded-lg border border-border bg-surface p-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-eagle focus:outline-none";
// Stitch pins the dialog 120px from the top rather than centring it.
const SHELL =
  "top-[120px] flex max-h-[calc(100dvh-140px)] w-[calc(100%-2rem)] max-w-[560px] translate-y-0 flex-col overflow-y-auto rounded-2xl border-0 bg-surface p-6 shadow-[0_24px_48px_rgba(16,24,40,0.18)]";
const SCRIM = "bg-[rgba(11,13,18,0.24)]";
// 09b draws its own border and a bluer scrim than 09a/09c.
const SHELL_COMPLETE = `${SHELL} border border-border`;
const SCRIM_COMPLETE = "bg-[rgba(16,24,40,0.24)]";

// 09a/09c's footer pills. The shared Button variants are 13px/500 with a
// vertical gradient; these dialogs draw 12px/600 on a 135deg one.
const CANCEL =
  "h-9 border-border px-4 text-xs font-semibold text-foreground-soft hover:border-border hover:bg-surface-sunken hover:text-foreground-soft";
function primaryClass(disabled: boolean, size: "xs" | "13" = "xs") {
  const text = size === "xs" ? "text-xs" : "text-[13px]";
  // Stitch 09c's unavailable pill: #E8EAED ground, #5F6672 words, no outline.
  return disabled
    ? cn("h-9 bg-border bg-none px-4 font-semibold text-muted-foreground shadow-none ring-0", text)
    : cn(
        "h-9 bg-action-stitch-diagonal px-5 font-semibold text-white shadow-sm hover:bg-action-stitch-diagonal hover:brightness-105",
        text,
      );
}

function Header({
  title,
  subtitle,
  tight = false,
}: {
  title: string;
  subtitle?: string;
  /** 09b: a shorter header on a darker line, with a 28px close. */
  tight?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 border-b",
        tight ? "border-border pb-4" : "border-border-subtle pb-5",
      )}
    >
      <div className="min-w-0">
        <DialogTitle className="text-lg font-semibold leading-tight tracking-normal text-foreground">
          {title}
        </DialogTitle>
        {subtitle ? (
          <DialogDescription className="mt-1 truncate text-[13px] text-muted-foreground">
            {subtitle}
          </DialogDescription>
        ) : (
          <DialogDescription className="sr-only">{title}</DialogDescription>
        )}
      </div>
      <DialogClose
        title="Close"
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
          tight ? "size-7" : "size-8",
        )}
      >
        <MaterialSymbol name={ms.close_opsz24} size={20} />
        <span className="sr-only">Close</span>
      </DialogClose>
    </div>
  );
}

function Footer({
  children,
  tight = false,
  inForm = false,
}: {
  children: React.ReactNode;
  tight?: boolean;
  /** Inside a form's gap-4 column, which already supplies 16 of Stitch's 24px. */
  inForm?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-end gap-3 border-t",
        inForm ? "mt-2" : "mt-6",
        tight ? "border-border pt-3" : "border-border-subtle pt-4",
      )}
    >
      {children}
    </div>
  );
}

function DateField({
  id,
  label,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          // The native picker stays clickable over the whole field; its own
          // icon is hidden so Stitch's calendar icon shows instead.
          className={cn(
            INPUT,
            "pr-10 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0",
            error && "border-[1.5px] border-danger-ink focus:border-danger-ink",
          )}
        />
        <MaterialSymbol
          name={ms.calendar_today}
          size={18}
          className={cn(
            "pointer-events-none absolute right-3 top-2.5",
            error ? "text-danger-ink" : "text-muted-foreground",
          )}
        />
      </div>
      {error && (
        <span id={`${id}-error`} className="mt-1 text-xs text-danger-ink">
          {error}
        </span>
      )}
    </div>
  );
}

function DurationChips({
  start,
  end,
  onPick,
}: {
  start: string;
  end: string;
  onPick: (weeks: number) => void;
}) {
  const weeks = weeksBetween(start, end);
  const chip = (active: boolean) =>
    cn(
      "h-7 rounded-full border px-3 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
      active
        ? "border-brand bg-accent-tint font-semibold text-accent"
        : "border-border bg-surface font-medium text-foreground-soft hover:bg-surface-sunken",
    );
  return (
    <div className="flex items-center gap-2 pt-0.5" role="group" aria-label="Duration">
      {[1, 2, 3].map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={weeks === n}
          disabled={!start}
          onClick={() => onPick(n)}
          className={chip(weeks === n)}
        >
          {n} {n === 1 ? "week" : "weeks"}
        </button>
      ))}
      {/* Custom is what any other pair of dates is; picking it changes nothing. */}
      <span aria-hidden className={cn(chip(weeks === null), "inline-flex items-center")}>
        Custom
      </span>
    </div>
  );
}

// ---- Create ---------------------------------------------------------------

export function CreateSprintDialog({
  projectId,
  open,
  onOpenChange,
  onChanged,
}: {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName("");
      setGoal("");
    }
  }

  async function submit(event: React.SubmitEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/projects/${projectId}/sprints`, {
        method: "POST",
        body: { name: name.trim(), goal: goal.trim() || undefined },
      });
      toast.success("Sprint created");
      onOpenChange(false);
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the sprint.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeButton={false} overlayClassName={SCRIM} className={SHELL}>
        <Header title="Create sprint" subtitle="Plan a cycle of work, then drag issues into it." />
        <form onSubmit={submit} className="flex flex-col gap-4 pt-5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="sprint-name" className={LABEL}>
              Sprint name
            </label>
            <input
              id="sprint-name"
              autoFocus
              maxLength={100}
              placeholder="e.g. Sprint 12"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={INPUT}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="sprint-goal" className={LABEL}>
              Goal (optional)
            </label>
            <textarea
              id="sprint-goal"
              maxLength={2000}
              placeholder="What should this sprint achieve?"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className={TEXTAREA}
            />
          </div>
          <Footer inForm>
            <Button type="button" variant="outline" className={CANCEL} onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="gradient"
              className={primaryClass(!name.trim() && !submitting)}
              loading={submitting}
              disabled={!name.trim()}
            >
              Create sprint
            </Button>
          </Footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---- Edit -----------------------------------------------------------------

export function EditSprintDialog({
  sprint,
  open,
  onOpenChange,
  onChanged,
}: {
  sprint: SprintWithProgressDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const [name, setName] = useState(sprint.name);
  const [goal, setGoal] = useState(sprint.goal ?? "");
  const [start, setStart] = useState(toDayInput(sprint.startDate));
  const [end, setEnd] = useState(toDayInput(sprint.endDate));
  const [submitting, setSubmitting] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(sprint.name);
      setGoal(sprint.goal ?? "");
      setStart(toDayInput(sprint.startDate));
      setEnd(toDayInput(sprint.endDate));
    }
  }
  const dateError = start && end && end <= start ? "End date must be after the start date." : undefined;

  async function submit(event: React.SubmitEvent) {
    event.preventDefault();
    if (!name.trim() || dateError) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/sprints/${sprint.id}`, {
        method: "PATCH",
        body: {
          name: name.trim(),
          goal: goal.trim(),
          ...(start ? { startDate: fromDayInput(start) } : {}),
          ...(end ? { endDate: fromDayInput(end) } : {}),
        },
      });
      toast.success("Sprint updated");
      onOpenChange(false);
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the sprint.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeButton={false}
        overlayClassName={SCRIM}
        className={SHELL}
        // Radix would focus the close button first and draw its ring on open.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          document.getElementById("edit-sprint-name")?.focus();
        }}
      >
        <Header title={`Edit ${sprint.name}`} />
        <form onSubmit={submit} className="flex flex-col gap-4 pt-5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="edit-sprint-name" className={LABEL}>
              Sprint name
            </label>
            <input
              id="edit-sprint-name"
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={INPUT}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="edit-sprint-goal" className={LABEL}>
              Goal (optional)
            </label>
            <textarea
              id="edit-sprint-goal"
              maxLength={2000}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className={TEXTAREA}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <DateField id="edit-sprint-start" label="Start date" value={start} onChange={setStart} />
            <DateField id="edit-sprint-end" label="End date" value={end} onChange={setEnd} error={dateError} />
          </div>
          <Footer inForm>
            <Button type="button" variant="outline" className={CANCEL} onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="gradient"
              className={primaryClass((!name.trim() || Boolean(dateError)) && !submitting)}
              loading={submitting}
              disabled={!name.trim() || Boolean(dateError)}
            >
              Save
            </Button>
          </Footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---- Delete ---------------------------------------------------------------

export function DeleteSprintDialog({
  sprint,
  open,
  onOpenChange,
  onChanged,
}: {
  sprint: SprintWithProgressDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const count = sprint.progress.totalIssues;

  async function submit() {
    setSubmitting(true);
    try {
      await apiRequest(`/api/sprints/${sprint.id}`, { method: "DELETE" });
      toast.success("Sprint deleted");
      onOpenChange(false);
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the sprint.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeButton={false} overlayClassName={SCRIM} className={SHELL}>
        <Header title={`Delete ${sprint.name}?`} />
        <p className="pt-5 text-sm text-foreground-soft">
          {sprint.status === "COMPLETED"
            ? "It leaves the history. Its issues keep their own status and stay where they are now."
            : count > 0
              ? `Its ${NUMBERS.format(count)} ${count === 1 ? "issue goes" : "issues go"} back to the backlog, in their current order.`
              : "It has no issues."}
        </p>
        <Footer>
          <Button type="button" variant="outline" className={CANCEL} onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" loading={submitting} onClick={submit}>
            Delete
          </Button>
        </Footer>
      </DialogContent>
    </Dialog>
  );
}

// ---- Start (09a, 09c) -----------------------------------------------------

export function StartSprintDialog({
  sprint,
  projectName,
  activeSprint,
  open,
  onOpenChange,
  onChanged,
  onGoTo,
}: {
  sprint: SprintWithProgressDto;
  projectName: string;
  /** The sprint already running, if any (BR-1). */
  activeSprint: { id: string; name: string } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
  onGoTo: (sprintId: string) => void;
}) {
  const fresh = () => {
    const s = toDayInput(sprint.startDate) || todayInput();
    // Two weeks unless the sprint already says otherwise (Stitch 09a).
    return { s, e: toDayInput(sprint.endDate) || endAfterWeeks(s, 2) };
  };
  const [name, setName] = useState(sprint.name);
  const [goal, setGoal] = useState(sprint.goal ?? "");
  const [start, setStart] = useState(() => fresh().s);
  const [end, setEnd] = useState(() => fresh().e);
  const [submitting, setSubmitting] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const f = fresh();
      setName(sprint.name);
      setGoal(sprint.goal ?? "");
      setStart(f.s);
      setEnd(f.e);
    }
  }

  const issues = sprint.progress.totalIssues;
  const unassigned = sprint.progress.unassignedOpen;
  const dateError = start && end && end <= start ? "End date must be after the start date." : undefined;
  const blocked = activeSprint !== null && activeSprint.id !== sprint.id;
  const ends = end && !dateError ? daysUntil(fromDayInput(end)) : null;
  const canSubmit = !blocked && !dateError && Boolean(start && end && name.trim()) && issues > 0;

  async function submit(event: React.SubmitEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      // BR-2: the dates are written first, then the start checks them.
      await apiRequest(`/api/sprints/${sprint.id}`, {
        method: "PATCH",
        body: {
          name: name.trim(),
          goal: goal.trim(),
          startDate: fromDayInput(start),
          endDate: fromDayInput(end),
        },
      });
      await apiRequest(`/api/sprints/${sprint.id}/start`, { method: "POST" });
      toast.success("Sprint started");
      onOpenChange(false);
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start the sprint.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeButton={false} overlayClassName={SCRIM} className={SHELL}>
        <Header
          title={`Start ${sprint.name}`}
          subtitle={`${projectName} · ${NUMBERS.format(issues)} ${issues === 1 ? "issue" : "issues"} planned`}
        />
        <form onSubmit={submit} className="flex flex-col gap-4 pt-5">
          {blocked && (
            // Stitch 09c.
            <div role="alert" className="flex items-start gap-2.5 rounded-[10px] border border-danger-line bg-[#FFF0F0] p-3 dark:bg-danger-tint">
              <MaterialSymbol name={ms.error} size={20} className="shrink-0 text-danger-ink" />
              <div className="text-[13px]">
                <span className="block font-semibold text-danger-ink">{activeSprint.name} is still active</span>
                <span className="text-foreground-soft">
                  Only one sprint can run at a time. Complete {activeSprint.name} before starting another.{" "}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    onGoTo(activeSprint.id);
                  }}
                  className="rounded font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  Go to {activeSprint.name} →
                </button>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="start-sprint-name" className={LABEL}>
              Sprint name
            </label>
            <input
              id="start-sprint-name"
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={INPUT}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="start-sprint-goal" className={LABEL}>
              Goal (optional)
            </label>
            <textarea
              id="start-sprint-goal"
              maxLength={2000}
              placeholder="What should this sprint achieve?"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className={TEXTAREA}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <DateField id="start-sprint-start" label="Start date" value={start} onChange={setStart} />
            <DateField id="start-sprint-end" label="End date" value={end} onChange={setEnd} error={dateError} />
          </div>
          <DurationChips start={start} end={end} onPick={(weeks) => setEnd(endAfterWeeks(start, weeks))} />

          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border-subtle bg-surface-sunken p-3 text-xs font-medium text-foreground-soft">
            <span className="flex items-center gap-2">
              <MaterialSymbol name={ms.task_alt} size={16} className="text-muted-foreground" />
              {NUMBERS.format(issues)} {issues === 1 ? "issue" : "issues"}
            </span>
            {issues === 0 ? (
              <>
                <span aria-hidden className="h-4 w-px bg-border" />
                <span className="flex items-center gap-2">
                  <MaterialSymbol name={ms.warning} size={16} className="text-cat-orange" />
                  Drag issues into {sprint.name} before starting
                </span>
              </>
            ) : (
              <>
                <span aria-hidden className="h-4 w-px bg-border" />
                <span className="flex items-center gap-2">
                  <MaterialSymbol
                    name={ms.person_off}
                    size={16}
                    className={unassigned > 0 ? "text-cat-orange" : "text-muted-foreground"}
                  />
                  {NUMBERS.format(unassigned)} unassigned
                </span>
                {ends !== null && (
                  <>
                    <span aria-hidden className="h-4 w-px bg-border" />
                    <span className="flex items-center gap-2">
                      <MaterialSymbol name={ms.schedule} size={16} className="text-muted-foreground" />
                      {ends > 1 ? `Ends in ${ends} days` : ends === 1 ? "Ends tomorrow" : ends === 0 ? "Ends today" : "Ends in the past"}
                    </span>
                  </>
                )}
              </>
            )}
          </div>

          <Footer inForm>
            <Button type="button" variant="outline" className={CANCEL} onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="gradient"
              className={primaryClass(!canSubmit && !submitting)}
              loading={submitting}
              disabled={!canSubmit}
            >
              Start sprint
            </Button>
          </Footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---- Complete (09b) -------------------------------------------------------

const BACKLOG = "backlog";

export function CompleteSprintDialog({
  sprint,
  targets,
  backlogIssues,
  open,
  onOpenChange,
  onChanged,
}: {
  sprint: SprintWithProgressDto;
  /** The planned sprints open issues may move to (BR-3). */
  targets: SprintWithProgressDto[];
  /** The whole backlog's size (07_sprint BR-15). */
  backlogIssues: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const { totalIssues, doneIssues } = sprint.progress;
  const openCount = totalIssues - doneIssues;
  const [destination, setDestination] = useState<string>(targets[0]?.id ?? BACKLOG);
  const [listOpen, setListOpen] = useState(false);
  const [openIssues, setOpenIssues] = useState<SprintIssuePageDto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      // Stitch 09b preselects the next sprint: unfinished work usually continues.
      setDestination(targets[0]?.id ?? BACKLOG);
      setListOpen(false);
      setOpenIssues(null);
    }
  }

  async function toggleList() {
    const next = !listOpen;
    setListOpen(next);
    if (next && !openIssues) {
      try {
        setOpenIssues(
          await apiRequest<SprintIssuePageDto>(`/api/sprints/${sprint.id}/issues?openOnly=true&take=50`),
        );
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not load the open issues.");
      }
    }
  }

  async function submit() {
    setSubmitting(true);
    try {
      await apiRequest(`/api/sprints/${sprint.id}/complete`, {
        method: "POST",
        body: { moveIncompleteToSprintId: destination === BACKLOG ? null : destination },
      });
      toast.success("Sprint completed");
      onOpenChange(false);
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not complete the sprint.");
    } finally {
      setSubmitting(false);
    }
  }

  const subtitle = [sprintRange(sprint.startDate, sprint.endDate), sprint.goal ? `Goal: ${sprint.goal}` : null]
    .filter(Boolean)
    .join(" · ");
  const options = [
    ...targets.map((t) => ({
      id: t.id,
      title: t.name,
      planned: true,
      detail: `${sprintRange(t.startDate, t.endDate)} · ${NUMBERS.format(t.progress.totalIssues)} ${t.progress.totalIssues === 1 ? "issue" : "issues"} already planned`,
    })),
    {
      id: BACKLOG,
      title: "Backlog",
      planned: false,
      detail: `${NUMBERS.format(backlogIssues)} ${backlogIssues === 1 ? "issue" : "issues"} · keeps their current order`,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeButton={false} overlayClassName={SCRIM_COMPLETE} className={SHELL_COMPLETE}>
        <Header title={`Complete ${sprint.name}`} subtitle={subtitle} tight />
        <div className="border-b border-border py-4">
          <div className="mb-2.5 flex items-baseline gap-1">
            <span className="text-2xl font-semibold leading-none text-foreground">{NUMBERS.format(doneIssues)}</span>
            <span className="text-sm font-medium text-foreground-soft">
              of {NUMBERS.format(totalIssues)} {totalIssues === 1 ? "issue" : "issues"} done
            </span>
          </div>
          <StatusBar progress={sprint.progress} />
          <StatusLegend progress={sprint.progress} />
        </div>

        {openCount > 0 && (
          <div className="pb-2 pt-4">
            <div role="radiogroup" aria-labelledby="complete-move-label">
              <p id="complete-move-label" className="mb-2.5 text-[13px] font-semibold text-foreground-soft">
                Move {NUMBERS.format(openCount)} open {openCount === 1 ? "issue" : "issues"} to
              </p>
              <div className="flex flex-col gap-2.5">
                {options.map((o) => {
                  const checked = destination === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => setDestination(o.id)}
                      className={cn(
                        "flex min-h-14 items-center gap-3 rounded-[10px] border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                        checked ? "border-brand bg-row-selected" : "border-border bg-surface hover:bg-surface-sunken",
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "flex size-4 shrink-0 items-center justify-center rounded-full border bg-surface",
                          checked ? "border-brand" : "border-control-off",
                        )}
                      >
                        {checked && <span className="size-2 rounded-full bg-brand" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className={cn("text-[13px] text-foreground", o.planned ? "font-semibold" : "font-medium")}>
                            {o.title}
                          </span>
                          {o.planned && (
                            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground-soft">
                              Planned
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{o.detail}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="mt-3">
              <button
                type="button"
                aria-expanded={listOpen}
                onClick={() => void toggleList()}
                className="inline-flex items-center gap-1 rounded text-[13px] font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {listOpen ? "Hide" : "Show"} {NUMBERS.format(openCount)} open {openCount === 1 ? "issue" : "issues"}
                <MaterialSymbol
                  name={ms.expand_more_opsz24}
                  size={16}
                  className={cn("transition-transform", listOpen && "rotate-180")}
                />
              </button>
              {listOpen && (
                <ul aria-label="Open issues" className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-border">
                  {!openIssues && <li className="px-3 py-2 text-xs text-muted-foreground">Loading…</li>}
                  {openIssues?.items.map((issue) => (
                    <li key={issue.id} className="flex items-center gap-2.5 border-b border-border-subtle px-3 py-2 text-xs last:border-b-0">
                      <TypeIcon type={issue.type} />
                      <span className="shrink-0 font-mono text-muted-foreground">{issue.key}</span>
                      <span className="min-w-0 flex-1 truncate text-foreground">{issue.title}</span>
                      <span
                        className={cn(
                          "shrink-0 rounded-[6px] px-2 py-0.5 text-[11px] font-medium",
                          statusPillClass(issue.workflowStatus?.color ?? "slate"),
                        )}
                      >
                        {issue.workflowStatus?.name ?? issue.status}
                      </span>
                    </li>
                  ))}
                  {openIssues && openIssues.total > openIssues.items.length && (
                    <li className="px-3 py-2 text-xs text-muted-foreground">
                      and {NUMBERS.format(openIssues.total - openIssues.items.length)} more
                    </li>
                  )}
                </ul>
              )}
            </div>
          </div>
        )}

        <div className="mt-3 flex items-start gap-2.5 rounded-lg bg-surface-sunken p-2.5">
          <MaterialSymbol name={ms.info} size={18} className="mt-0.5 shrink-0 text-muted-foreground" />
          <p className="text-xs leading-relaxed text-muted-foreground">
            Completed sprints can&apos;t be reopened. Done issues stay with {sprint.name} for reports.
          </p>
        </div>

        <Footer tight>
          <Button
            type="button"
            variant="ghost"
            className="h-9 px-4 text-[13px] font-medium text-foreground-soft hover:bg-muted hover:text-foreground-soft"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="gradient"
            className={primaryClass(false, "13")}
            loading={submitting}
            onClick={submit}
          >
            Complete sprint
          </Button>
        </Footer>
      </DialogContent>
    </Dialog>
  );
}
