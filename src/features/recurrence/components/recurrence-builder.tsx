"use client";

import { useMemo, useState } from "react";
import { Switch } from "@/shared/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import { zonedToday } from "@/shared/lib/org-day";
import { useOrgTimeZone } from "@/shared/hooks/use-org-today";
import { initialsOf, stableColour } from "@/shared/lib/stable-colour";
import {
  FIELD,
  GHOST_BUTTON,
  ICON_BUTTON,
  INK,
  MUTED,
  PRIMARY_BUTTON,
  PillSelect,
  SWITCH_ON,
  WIDE_DIALOG,
} from "@/shared/components/settings/settings-parts";
import { runDate } from "@/features/recurrence/lib/run-date";
import {
  describeSchedule,
  nextOccurrence,
  RECURRENCE_FREQUENCIES,
  type RecurrenceFrequencyDto,
  type RecurrenceModeDto,
} from "@/features/recurrence/lib/schedule";
import { MAX_INTERVAL } from "@/features/recurrence/validation/recurrence.schemas";
import type { RecurrenceDto } from "@/features/recurrence/types/recurrence.types";

// The recurrence builder (32_recurring.md §6), drawn as Stitch 23e.
//
// Shows the next three dates it would fire, live. A schedule you cannot preview
// is a schedule you find out about on Monday — and "every other Tuesday" is
// exactly the kind of rule people get one week out of phase.

const DAY_INITIALS = ["S", "M", "T", "W", "T", "F", "S"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Stitch draws the week Monday first. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const FREQUENCY_UNIT: Record<RecurrenceFrequencyDto, [string, string]> = {
  DAILY: ["Day", "Days"],
  WEEKLY: ["Week", "Weeks"],
  MONTHLY: ["Month", "Months"],
};

const ISSUE_TYPES = ["EPIC", "STORY", "TASK", "BUG"] as const;
const PRIORITIES = ["LOWEST", "LOW", "MEDIUM", "HIGH", "HIGHEST"] as const;
const pretty = (v: string) => v.charAt(0) + v.slice(1).toLowerCase();

/** `YYYY-MM-DD` for a date input. */
const toDateInput = (iso: string) => iso.slice(0, 10);
const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const fromClock = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

export interface RecurrenceFormValue {
  name: string;
  mode: RecurrenceModeDto;
  frequency: RecurrenceFrequencyDto;
  interval: number;
  startsOn: string;
  weekdays: number[];
  dayOfMonth: number | null;
  timeOfDay: number;
  timeZone: string;
  skipWeekends: boolean;
  skipIfOpen: boolean;
  intervalDays: number | null;
  title: string;
  description: string | null;
  type: (typeof ISSUE_TYPES)[number];
  priority: (typeof PRIORITIES)[number];
  assigneeId: string | null;
  reporterId?: string;
  dueInDays: number | null;
  endsOn: string | null;
  maxOccurrences: number | null;
}

/** The browser's own zone, offered in the picker beside the organization's. */
export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/**
 * A new schedule starts in the organization's zone (ADR-0095, amending
 * ADR-0051 §7), on today's weekday and date there, so its preview and the
 * organization's "today" agree. The picker still offers every zone.
 */
export function blankRecurrence(
  over: Partial<RecurrenceFormValue> = {},
  timeZone: string = localTimeZone(),
): RecurrenceFormValue {
  const now = new Date();
  const today = zonedToday(timeZone, now);
  return {
    name: "",
    mode: "FIXED_SCHEDULE",
    frequency: "WEEKLY",
    interval: 1,
    startsOn: now.toISOString(),
    weekdays: [today.getUTCDay()],
    dayOfMonth: today.getUTCDate(),
    timeOfDay: 540,
    timeZone,
    skipWeekends: false,
    skipIfOpen: false,
    intervalDays: 7,
    title: "",
    description: null,
    type: "TASK",
    priority: "MEDIUM",
    assigneeId: null,
    dueInDays: null,
    endsOn: null,
    maxOccurrences: null,
    ...over,
  };
}

export function fromDto(dto: RecurrenceDto): RecurrenceFormValue {
  return {
    name: dto.name,
    mode: dto.mode,
    frequency: dto.frequency,
    interval: dto.interval,
    startsOn: dto.startsOn,
    weekdays: dto.weekdays,
    dayOfMonth: dto.dayOfMonth,
    timeOfDay: dto.timeOfDay,
    timeZone: dto.timeZone,
    skipWeekends: dto.skipWeekends,
    skipIfOpen: dto.skipIfOpen,
    intervalDays: dto.intervalDays,
    title: dto.title,
    description: dto.description,
    type: dto.type as (typeof ISSUE_TYPES)[number],
    priority: dto.priority as (typeof PRIORITIES)[number],
    assigneeId: dto.assignee?.id ?? null,
    reporterId: dto.reporter.id,
    dueInDays: dto.dueInDays,
    endsOn: dto.endsOn,
    maxOccurrences: dto.maxOccurrences,
  };
}

/** A section of the dialog: 12px/600 muted label, then its fields. */
function Part({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label={label}>
      <h3 className={cn("mb-2.5 text-xs font-semibold", MUTED)}>{label}</h3>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

/** Stitch 23e's segmented pill. `multi` lets more than one segment be on. */
function Segments<T extends string>({
  label,
  options,
  isOn,
  onPick,
  multi,
}: {
  label: string;
  options: { value: T; label: string }[];
  isOn: (value: T) => boolean;
  onPick: (value: T) => void;
  multi?: boolean;
}) {
  return (
    <div
      role={multi ? "group" : "radiogroup"}
      aria-label={label}
      className="inline-flex gap-0.5 self-start rounded-full bg-[#F1F3F5] p-[3px] dark:bg-muted"
    >
      {options.map((o) => {
        const on = isOn(o.value);
        return (
          <button
            key={o.value}
            type="button"
            role={multi ? undefined : "radio"}
            aria-checked={multi ? undefined : on}
            aria-pressed={multi ? on : undefined}
            onClick={() => onPick(o.value)}
            className={cn(
              "h-[30px] rounded-full px-3.5 text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
              on
                ? "bg-surface font-semibold text-[#0B0D12] shadow-[0_1px_2px_rgba(11,13,18,0.08)] dark:text-foreground"
                : "font-medium text-[#5F6672] hover:text-[#2E3440] dark:text-muted-foreground dark:hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const SELECT =
  "h-[34px] rounded-[10px] border border-[#E8EAED] bg-surface pl-3 pr-8 text-[13px] text-[#0B0D12] dark:border-border dark:text-foreground";

export function RecurrenceBuilder({
  open,
  isNew,
  editing,
  members,
  saving,
  onSave,
  onClose,
}: {
  open: boolean;
  /** "New schedule" rather than "Edit schedule"; defaults to whether it has a name. */
  isNew?: boolean;
  /** The value to start from — a blank template, or one prefilled from an issue. */
  editing: RecurrenceFormValue;
  members: { userId: string; name: string }[];
  saving: boolean;
  onSave: (value: RecurrenceFormValue) => void;
  onClose: () => void;
}) {
  const [v, setV] = useState<RecurrenceFormValue>(editing);
  const orgZone = useOrgTimeZone();
  // Stop after: a date and a count can both be set (BR-11), so these are two
  // toggles rather than Stitch's three-way choice. Never turns both off.
  const [stopOnDate, setStopOnDate] = useState(editing.endsOn !== null);
  const [stopAfterCount, setStopAfterCount] = useState(editing.maxOccurrences !== null);
  // Read once, when the dialog opens. The preview must not shift under the
  // cursor every time a keystroke re-renders, and a clock read during render
  // is not idempotent.
  const [openedAt] = useState(() => Date.now());
  const set = <K extends keyof RecurrenceFormValue>(key: K, value: RecurrenceFormValue[K]) =>
    setV((prev) => ({ ...prev, [key]: value }));

  const endsOn = stopOnDate ? v.endsOn : null;
  const maxOccurrences = stopAfterCount ? v.maxOccurrences : null;

  const zones = useMemo(() => {
    // `supportedValuesOf` is not in every runtime's lib types yet; the fallback
    // keeps the picker usable rather than empty.
    const supported = (
      Intl as unknown as { supportedValuesOf?: (k: string) => string[] }
    ).supportedValuesOf;
    const all = supported ? supported("timeZone") : [];
    // "UTC" is NOT in that list — but it is what `resolvedOptions()` returns on
    // a server-ish machine and it is the column's default, so without this the
    // picker renders blank for the commonest starting value. The stored zone is
    // unioned in for the same reason: a value the runtime cannot enumerate must
    // still be shown rather than silently disappearing.
    return [...new Set([...all, "UTC", editing.timeZone, orgZone, localTimeZone()])].sort();
  }, [editing.timeZone, orgZone]);

  // The three dates it would actually fire. Computed with the same pure
  // function the server schedules from, so the preview cannot promise a date
  // the scheduler would not pick.
  const preview = useMemo(() => {
    if (v.mode === "AFTER_COMPLETION") return [];
    const rule = {
      frequency: v.frequency,
      interval: v.interval,
      startsOn: new Date(v.startsOn),
      weekdays: v.weekdays,
      dayOfMonth: v.dayOfMonth,
      timeOfDay: v.timeOfDay,
      timeZone: v.timeZone,
      skipWeekends: v.skipWeekends,
      endsOn: endsOn ? new Date(endsOn) : null,
    };
    const out: Date[] = [];
    let at = new Date(Math.max(openedAt, new Date(v.startsOn).getTime()) - 1);
    const most = maxOccurrences !== null ? Math.min(3, maxOccurrences) : 3;
    for (let i = 0; i < most; i++) {
      const next = nextOccurrence(rule, at);
      if (!next) break;
      out.push(next);
      at = next;
    }
    return out;
  }, [v, openedAt, endsOn, maxOccurrences]);

  const summary =
    v.mode === "AFTER_COMPLETION"
      ? `${v.intervalDays ?? 0} day${v.intervalDays === 1 ? "" : "s"} after the last one is done`
      : describeSchedule({
          frequency: v.frequency,
          interval: v.interval,
          weekdays: v.weekdays,
          dayOfMonth: v.dayOfMonth,
          timeOfDay: v.timeOfDay,
          timeZone: v.timeZone,
          skipWeekends: v.skipWeekends,
          startsOn: new Date(v.startsOn),
        });

  const problem = !v.name.trim()
    ? "Give the schedule a name."
    : !v.title.trim()
      ? "Give the issue it creates a title."
      : v.mode === "AFTER_COMPLETION" && !v.intervalDays
        ? "Say how many days after completion."
        : stopOnDate && !v.endsOn
          ? "Pick the date it stops."
          : stopAfterCount && !v.maxOccurrences
            ? "Say how many times it runs."
            : null;

  const titleNew = isNew ?? !editing.name;
  const assignee = members.find((m) => m.userId === v.assigneeId);
  const unit = FREQUENCY_UNIT[v.frequency][v.interval === 1 ? 0 : 1];

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={WIDE_DIALOG} closeButton={false}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          title="Close"
          className={cn(ICON_BUTTON, "absolute right-[22px] top-[22px] size-8")}
        >
          <MaterialSymbol name={ms.close} size={20} />
        </button>
        <div className="mb-5 pr-10">
          <DialogTitle className={cn("mb-3 text-lg font-semibold", INK)}>
            {titleNew ? "New schedule" : "Edit schedule"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Choose a schedule and the issue it should create each time.
          </DialogDescription>
          <input
            aria-label="Schedule name"
            value={v.name}
            onChange={(e) => set("name", e.target.value)}
            maxLength={80}
            placeholder="Monday standup"
            className={cn(FIELD, "h-10 w-full rounded-[10px] px-3.5 text-sm font-medium")}
          />
        </div>

        <div className="flex flex-col items-start gap-6 md:flex-row">
          <div className="flex w-full flex-col gap-5 md:w-[540px] md:shrink-0">
            <Part label="Schedule">
              <Segments<RecurrenceModeDto>
                label="Repeat"
                options={[
                  { value: "FIXED_SCHEDULE", label: "On a schedule" },
                  { value: "AFTER_COMPLETION", label: "After the last one is done" },
                ]}
                isOn={(m) => v.mode === m}
                onPick={(m) => set("mode", m)}
              />

              {v.mode === "AFTER_COMPLETION" ? (
                <label className="flex items-center gap-2.5 text-[13px] text-[#2E3440] dark:text-foreground-soft">
                  <input
                    type="number"
                    aria-label="Days after completion"
                    min={1}
                    max={365}
                    value={v.intervalDays ?? ""}
                    onChange={(e) => set("intervalDays", Number(e.target.value) || null)}
                    className={cn(FIELD, "w-16")}
                  />
                  days after the last one is done
                </label>
              ) : (
                <>
                  <div className="flex items-center gap-2.5 text-[13px] text-[#2E3440] dark:text-foreground-soft">
                    <span>Every</span>
                    <input
                      type="number"
                      aria-label="Interval"
                      min={1}
                      max={MAX_INTERVAL}
                      value={v.interval}
                      onChange={(e) => set("interval", Math.max(1, Number(e.target.value) || 1))}
                      className={cn(FIELD, "w-16")}
                    />
                    <PillSelect
                      aria-label="Frequency"
                      value={v.frequency}
                      onChange={(e) => set("frequency", e.target.value as RecurrenceFrequencyDto)}
                      selectClassName={SELECT}
                      iconClassName={cn("right-2.5", MUTED)}
                    >
                      {RECURRENCE_FREQUENCIES.map((f) => (
                        <option key={f} value={f}>
                          {FREQUENCY_UNIT[f][v.interval === 1 ? 0 : 1]}
                        </option>
                      ))}
                    </PillSelect>
                    <span className="sr-only">{unit}</span>
                  </div>

                  {v.frequency === "WEEKLY" && (
                    <div role="group" aria-label="On these days" className="flex items-center gap-2">
                      {WEEK_ORDER.map((day) => {
                        const on = v.weekdays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            aria-label={DAY_NAMES[day]}
                            aria-pressed={on}
                            onClick={() =>
                              set(
                                "weekdays",
                                on
                                  ? v.weekdays.filter((d) => d !== day)
                                  : [...v.weekdays, day].sort((a, b) => a - b),
                              )
                            }
                            className={cn(
                              "flex size-8 items-center justify-center rounded-full text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                              on
                                ? "bg-[#276ECA] text-white dark:bg-brand"
                                : "border border-[#E8EAED] bg-[#F8F9FA] text-[#2E3440] hover:bg-[#F1F3F5] dark:border-border dark:bg-surface-sunken dark:text-foreground",
                            )}
                          >
                            {DAY_INITIALS[day]}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {v.frequency === "MONTHLY" && (
                    <label className="flex items-center gap-2.5 text-[13px] text-[#2E3440] dark:text-foreground-soft">
                      On day
                      <input
                        type="number"
                        aria-label="Day of the month"
                        min={1}
                        max={31}
                        value={v.dayOfMonth ?? 1}
                        onChange={(e) => set("dayOfMonth", Number(e.target.value) || 1)}
                        className={cn(FIELD, "w-16")}
                      />
                      <span className={cn("text-xs", MUTED)}>
                        The 31st falls back to the last day of short months.
                      </span>
                    </label>
                  )}

                  <div className="flex items-center gap-2.5">
                    <label className={cn(FIELD, "flex flex-1 items-center gap-1.5")}>
                      <span className={MUTED}>Starts</span>
                      <input
                        type="date"
                        aria-label="Starts on"
                        value={toDateInput(v.startsOn)}
                        onChange={(e) =>
                          e.target.value &&
                          set("startsOn", new Date(`${e.target.value}T00:00:00Z`).toISOString())
                        }
                        className="min-w-0 flex-1 bg-transparent focus-visible:outline-none"
                      />
                    </label>
                    <input
                      type="time"
                      aria-label="At"
                      value={clock(v.timeOfDay)}
                      onChange={(e) => e.target.value && set("timeOfDay", fromClock(e.target.value))}
                      className={cn(FIELD, "w-[104px]")}
                    />
                    <PillSelect
                      aria-label="Time zone"
                      value={v.timeZone}
                      onChange={(e) => set("timeZone", e.target.value)}
                      selectClassName={cn(SELECT, "max-w-[180px]")}
                      iconClassName={cn("right-2.5", MUTED)}
                    >
                      {zones.map((z) => (
                        <option key={z} value={z}>
                          {z}
                        </option>
                      ))}
                    </PillSelect>
                  </div>

                  {v.frequency === "DAILY" && (
                    <label className="flex items-center gap-2.5 text-[13px] text-[#2E3440] dark:text-foreground-soft">
                      <Switch
                        size="sm"
                        checked={v.skipWeekends}
                        className={cn(v.skipWeekends && SWITCH_ON)}
                        onCheckedChange={(c) => set("skipWeekends", c)}
                      />
                      Skip weekends
                    </label>
                  )}

                  <label className="flex items-center gap-2.5 text-[13px] text-[#2E3440] dark:text-foreground-soft">
                    <Switch
                      size="sm"
                      checked={v.skipIfOpen}
                      className={cn(v.skipIfOpen && SWITCH_ON)}
                      onCheckedChange={(c) => set("skipIfOpen", c)}
                    />
                    Skip if the last one is still open
                  </label>
                </>
              )}
            </Part>

            <Part label="The issue it creates">
              <input
                aria-label="Issue title"
                value={v.title}
                onChange={(e) => set("title", e.target.value)}
                maxLength={200}
                placeholder="Run the standup"
                className={cn(FIELD, "h-9 w-full px-3")}
              />
              <textarea
                aria-label="Issue description"
                value={v.description ?? ""}
                onChange={(e) => set("description", e.target.value || null)}
                rows={2}
                placeholder="Description (optional)"
                className={cn(FIELD, "h-auto w-full resize-none rounded-[10px] px-3 py-2 leading-[1.45]")}
              />
              <div className="flex items-center gap-2.5">
                <PillSelect
                  aria-label="Issue type"
                  value={v.type}
                  onChange={(e) => set("type", e.target.value as (typeof ISSUE_TYPES)[number])}
                  className="flex-1"
                  selectClassName={SELECT}
                  iconClassName={cn("right-2.5", MUTED)}
                >
                  {ISSUE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {pretty(t)}
                    </option>
                  ))}
                </PillSelect>
                <PillSelect
                  aria-label="Priority"
                  value={v.priority}
                  onChange={(e) => set("priority", e.target.value as (typeof PRIORITIES)[number])}
                  className="flex-1"
                  selectClassName={SELECT}
                  iconClassName={cn("right-2.5", MUTED)}
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {pretty(p)}
                    </option>
                  ))}
                </PillSelect>
                <span className="relative flex h-[34px] flex-[1.4] items-center gap-2 rounded-[10px] border border-[#E8EAED] bg-surface pl-2.5 pr-8 dark:border-border">
                  {assignee && (
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white",
                        stableColour(assignee.name),
                      )}
                    >
                      {initialsOf(assignee.name)}
                    </span>
                  )}
                  <select
                    aria-label="Assign to"
                    value={v.assigneeId ?? ""}
                    onChange={(e) => set("assigneeId", e.target.value || null)}
                    className="w-full cursor-pointer appearance-none bg-transparent text-[13px] text-[#0B0D12] focus-visible:outline-none dark:text-foreground"
                  >
                    <option value="">Nobody</option>
                    {members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  <MaterialSymbol
                    name={ms.expand_more}
                    size={16}
                    className={cn("pointer-events-none absolute right-2.5", MUTED)}
                  />
                </span>
              </div>
              <label className="flex items-center gap-2.5 text-[13px] text-[#2E3440] dark:text-foreground-soft">
                Due in
                <input
                  type="number"
                  aria-label="Due in days"
                  min={0}
                  max={365}
                  value={v.dueInDays ?? ""}
                  onChange={(e) =>
                    set("dueInDays", e.target.value === "" ? null : Number(e.target.value))
                  }
                  placeholder="—"
                  className={cn(FIELD, "w-16")}
                />
                days
              </label>
            </Part>

            <Part label="Stop after">
              <Segments<"NEVER" | "DATE" | "COUNT">
                label="Stop after"
                multi
                options={[
                  { value: "NEVER", label: "Never" },
                  { value: "DATE", label: "On a date" },
                  { value: "COUNT", label: "After a number" },
                ]}
                isOn={(o) =>
                  o === "NEVER" ? !stopOnDate && !stopAfterCount : o === "DATE" ? stopOnDate : stopAfterCount
                }
                onPick={(o) => {
                  if (o === "NEVER") {
                    setStopOnDate(false);
                    setStopAfterCount(false);
                  } else if (o === "DATE") setStopOnDate(!stopOnDate);
                  else setStopAfterCount(!stopAfterCount);
                }}
              />
              {(stopOnDate || stopAfterCount) && (
                <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-[#2E3440] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-[180ms] dark:text-foreground-soft">
                  {stopOnDate && (
                    <label className="flex items-center gap-2">
                      On
                      <input
                        type="date"
                        aria-label="Stops on"
                        value={v.endsOn ? toDateInput(v.endsOn) : ""}
                        onChange={(e) =>
                          set(
                            "endsOn",
                            e.target.value
                              ? new Date(`${e.target.value}T23:59:59Z`).toISOString()
                              : null,
                          )
                        }
                        className={cn(FIELD, "w-40")}
                      />
                    </label>
                  )}
                  {stopOnDate && stopAfterCount && <span className={MUTED}>or</span>}
                  {stopAfterCount && (
                    <label className="flex items-center gap-2">
                      After
                      <input
                        type="number"
                        aria-label="Stops after this many"
                        min={1}
                        max={1000}
                        value={v.maxOccurrences ?? ""}
                        onChange={(e) =>
                          set("maxOccurrences", e.target.value === "" ? null : Number(e.target.value))
                        }
                        className={cn(FIELD, "w-20")}
                      />
                      issues
                    </label>
                  )}
                </div>
              )}
            </Part>
          </div>

          <aside
            aria-label="Summary"
            className="w-full rounded-2xl bg-[#EAF3FD] p-[18px] dark:bg-accent-tint md:w-[260px] md:shrink-0"
          >
            <h3 className={cn("mb-3.5 text-sm font-semibold", INK)}>{summary}</h3>
            {v.mode === "AFTER_COMPLETION" ? (
              <p className="text-[13px] text-[#2E3440] dark:text-foreground-soft">
                The next issue is created {v.intervalDays ?? "some"} day
                {v.intervalDays === 1 ? "" : "s"} after the current one is done.
              </p>
            ) : (
              <>
                <p className={cn("mb-2.5 text-[11px] font-semibold uppercase tracking-[0.04em]", MUTED)}>
                  Next
                </p>
                {preview.length === 0 ? (
                  <p className="text-[13px] text-[#2E3440] dark:text-foreground-soft">
                    It won&apos;t run again with these settings.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2.5">
                    {preview.map((d) => (
                      <li
                        key={d.getTime()}
                        className="flex items-center gap-2 text-[13px] text-[#2E3440] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150 dark:text-foreground-soft"
                      >
                        <MaterialSymbol
                          name={ms.calendar_today}
                          size={16}
                          className="text-[#2F7EDA] dark:text-primary-ink"
                        />
                        {runDate(d, v.timeZone, openedAt)}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </aside>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-[#E8EAED] pt-4 dark:border-border">
          {problem && (
            <p role="status" className="mr-auto text-xs font-medium text-[#C2413F] dark:text-danger-text">
              {problem}
            </p>
          )}
          <button type="button" className={GHOST_BUTTON} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className={PRIMARY_BUTTON}
            disabled={Boolean(problem) || saving}
            onClick={() => onSave({ ...v, endsOn, maxOccurrences })}
          >
            {titleNew ? "Create schedule" : "Save changes"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
