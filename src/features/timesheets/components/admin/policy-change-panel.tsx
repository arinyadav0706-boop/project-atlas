"use client";

import { useId, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/shared/components/ui/drawer";
import { ICON_BUTTON, PillSelect } from "@/shared/components/settings/settings-parts";
import { AdminSwitch, FieldError } from "@/features/admin/components/admin-parts";
import { timesheetAdminApi } from "@/features/timesheets/api/timesheet-admin-api";
import { dateLabel, minutesLabel } from "@/features/timesheets/lib/format";
import { WEEKDAYS, transitionPeriod } from "@/features/timesheets/lib/policy-change";
import type {
  ApproverRelationDto,
  NotesRequirementDto,
  PolicyValuesDto,
  TimesheetPolicyViewDto,
} from "@/features/timesheets/types/timesheet-admin.types";
import { policyChangeSchema } from "@/features/timesheets/validation/timesheet-admin.schemas";
import {
  HELP,
  PANEL_INPUT,
  PANEL_LABEL,
  SECONDARY_PILL,
  SOLID_PILL,
  Segmented,
  timeZoneLabel,
} from "@/features/timesheets/components/admin/timesheet-admin-parts";

// 30f: the 560px panel that writes the one scheduled change (39 BR-19..BR-23).
// Today's rules are never edited; the change starts at the next period.

const FALLBACK_ZONES = ["UTC", "Asia/Kolkata", "Asia/Singapore", "Asia/Dubai", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "Australia/Sydney"];

function zones(current: string[]): string[] {
  const all =
    typeof Intl.supportedValuesOf === "function" ? ["UTC", ...Intl.supportedValuesOf("timeZone")] : FALLBACK_ZONES;
  return [...new Set([...current, ...all])];
}

const SELECT = cn(PANEL_INPUT, "rounded-[10px] pr-9 text-sm");
const SELECT_ICON = "right-3 text-[#5F6672] dark:text-muted-foreground";

export function PolicyChangePanel({
  view,
  onClose,
  onSaved,
}: {
  view: TimesheetPolicyViewDto;
  onClose: () => void;
  onSaved: (next: TimesheetPolicyViewDto) => void;
}) {
  const base: PolicyValuesDto = view.scheduled ?? view.current;
  const effectiveFrom = view.scheduled?.effectiveFrom ?? view.nextEffectiveFrom;
  const [v, setV] = useState<PolicyValuesDto>({
    timezone: base.timezone,
    weekStartDay: base.weekStartDay,
    dueWeekday: base.dueWeekday,
    dueTime: base.dueTime,
    autoLockOnApproval: base.autoLockOnApproval,
    lockAfterDays: base.lockAfterDays,
    overtimeDailyMinutes: base.overtimeDailyMinutes,
    notesRequired: base.notesRequired,
    defaultBillable: base.defaultBillable,
    employeesMayOverrideBillable: base.employeesMayOverrideBillable,
    approverRelations: base.approverRelations,
    approvalMode: base.approvalMode,
  });
  const [lockDays, setLockDays] = useState(String(base.lockAfterDays ?? 30));
  const [otH, setOtH] = useState(base.overtimeDailyMinutes === null ? "" : String(Math.floor(base.overtimeDailyMinutes / 60)));
  const [otM, setOtM] = useState(base.overtimeDailyMinutes === null ? "" : String(base.overtimeDailyMinutes % 60));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [zoneList] = useState(() => zones([view.current.timezone, base.timezone]));
  const ids = useId();
  const set = <K extends keyof PolicyValuesDto>(k: K, value: PolicyValuesDto[K]) => setV((p) => ({ ...p, [k]: value }));
  const lockOn = v.lockAfterDays !== null;
  const customOt = v.overtimeDailyMinutes !== null;
  const transition = v.weekStartDay === view.current.weekStartDay ? null : transitionPeriod(effectiveFrom, v.weekStartDay);
  const { counts } = view;

  function toggleRelation(r: ApproverRelationDto, on: boolean) {
    set("approverRelations", on ? [...v.approverRelations, r] : v.approverRelations.filter((x) => x !== r));
  }

  async function save() {
    const minutes = customOt ? (Number(otH) || 0) * 60 + (Number(otM) || 0) : null;
    const parsed = policyChangeSchema.safeParse({
      ...v,
      lockAfterDays: lockOn ? Number(lockDays) : null,
      overtimeDailyMinutes: minutes,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the fields.");
    setBusy(true);
    setError(null);
    try {
      const next = await timesheetAdminApi.schedulePolicy(parsed.data);
      toast.success(`Change saved — takes effect ${dateLabel(next.scheduled?.effectiveFrom ?? effectiveFrom)}`);
      onSaved(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the change.");
      setBusy(false);
    }
  }

  const approvers: { r: ApproverRelationDto; label: string; help: string }[] = [
    { r: "REPORTING", label: "Reporting manager", help: "Their team's manager" },
    {
      r: "FUNCTIONAL",
      label: "Functional manager",
      help: `${counts.withFunctionalManager} of ${counts.activePeople} active people have one; their weeks would go to an org admin instead.`,
    },
    {
      r: "PROJECT",
      label: "Project lead",
      help: `Approves their project's lines. ${counts.projectsWithLead} of ${counts.projects} projects have a lead.`,
    },
  ];

  return (
    <Drawer open onOpenChange={(o) => !o && onClose()}>
      <DrawerContent
        closeButton={false}
        overlayClassName="bg-[rgba(11,13,18,0.4)]"
        className="w-[560px] max-w-[100vw] border-l border-[#E8EAED] bg-surface shadow-none duration-200 motion-reduce:animate-none dark:border-border"
      >
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
          <div className="flex flex-col gap-1.5 pb-1">
            <div className="flex items-center justify-between gap-3">
              <DrawerTitle className="text-xl font-semibold text-[#0B0D12] dark:text-foreground">
                {view.scheduled ? "Edit scheduled change" : "Schedule a change"}
              </DrawerTitle>
              <DrawerClose aria-label="Close panel" className={cn(ICON_BUTTON, "size-8")}>
                <MaterialSymbol name={ms.close} size={20} />
              </DrawerClose>
            </div>
            <DrawerDescription className="text-sm text-[#5F6672] dark:text-muted-foreground">
              Takes effect {dateLabel(effectiveFrom)}. Weeks before that keep today&apos;s rules.
            </DrawerDescription>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-tz`} className={PANEL_LABEL}>
              Time zone
            </label>
            <PillSelect
              id={`${ids}-tz`}
              value={v.timezone}
              onChange={(e) => set("timezone", e.target.value)}
              iconSize={18}
              className="w-full"
              iconClassName={SELECT_ICON}
              selectClassName={SELECT}
            >
              {zoneList.map((z) => (
                <option key={z} value={z}>
                  {timeZoneLabel(z)}
                </option>
              ))}
            </PillSelect>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-week`} className={PANEL_LABEL}>
              Week starts on
            </label>
            <PillSelect
              id={`${ids}-week`}
              value={v.weekStartDay}
              onChange={(e) => set("weekStartDay", Number(e.target.value))}
              iconSize={18}
              className="w-full"
              iconClassName={SELECT_ICON}
              selectClassName={SELECT}
            >
              {WEEKDAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </PillSelect>
            {transition && (
              <p className={HELP}>
                One {transition.days}-day period runs {dateLabel(transition.start)} – {dateLabel(transition.end)} to bridge
                the change.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <span className={PANEL_LABEL} id={`${ids}-due`}>
              Deadline
            </span>
            <div className="flex items-center gap-2">
              <PillSelect
                aria-labelledby={`${ids}-due`}
                value={v.dueWeekday}
                onChange={(e) => set("dueWeekday", Number(e.target.value))}
                iconSize={18}
                iconClassName={SELECT_ICON}
                selectClassName={cn(SELECT, "w-[150px]")}
              >
                {WEEKDAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </PillSelect>
              <input
                aria-label="Deadline time"
                value={v.dueTime}
                onChange={(e) => set("dueTime", e.target.value)}
                placeholder="HH:MM"
                className={cn(PANEL_INPUT, "w-[76px] text-sm tabular-nums")}
              />
              <span className="text-sm text-[#5F6672] dark:text-muted-foreground">after the week ends</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className={PANEL_LABEL}>Lock a week when it&apos;s approved</span>
            <AdminSwitch
              checked={v.autoLockOnApproval}
              onCheckedChange={(on) => set("autoLockOnApproval", on)}
              label="Lock a week when it's approved"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className={PANEL_LABEL}>Lock weeks older than</span>
            <span className="flex items-center gap-2.5">
              <AdminSwitch
                checked={lockOn}
                onCheckedChange={(on) => set("lockAfterDays", on ? Number(lockDays) || 30 : null)}
                label="Lock weeks older than"
              />
              <input
                type="number"
                min={1}
                max={365}
                aria-label="Days"
                disabled={!lockOn}
                value={lockDays}
                onChange={(e) => {
                  setLockDays(e.target.value);
                  set("lockAfterDays", Number(e.target.value) || 1);
                }}
                className={cn(PANEL_INPUT, "h-[34px] w-[60px] px-2.5 text-center text-sm tabular-nums disabled:bg-[#F8F9FA] dark:disabled:bg-surface-sunken")}
              />
              <span className="text-sm text-[#5F6672] dark:text-muted-foreground">days</span>
            </span>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className={cn(PANEL_LABEL, "mb-2")}>Overtime above</legend>
            <label className="flex items-center gap-2 text-sm text-[#0B0D12] dark:text-foreground">
              <input
                type="radio"
                name={`${ids}-ot`}
                checked={!customOt}
                onChange={() => set("overtimeDailyMinutes", null)}
                className="accent-[#2F7EDA]"
              />
              The working day ({minutesLabel(view.workingMinutesPerDay)})
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-sm text-[#0B0D12] dark:text-foreground">
                <input
                  type="radio"
                  name={`${ids}-ot`}
                  checked={customOt}
                  onChange={() => set("overtimeDailyMinutes", (Number(otH) || 8) * 60 + (Number(otM) || 0))}
                  className="accent-[#2F7EDA]"
                />
                A custom day
              </label>
              <span className="flex items-center gap-1.5">
                {(
                  [
                    ["Hours", "h", otH, setOtH],
                    ["Minutes", "m", otM, setOtM],
                  ] as const
                ).map(([label, ph, value, setter]) => (
                  <span key={label} className="flex items-center gap-1.5">
                    <input
                      aria-label={label}
                      placeholder={ph}
                      inputMode="numeric"
                      disabled={!customOt}
                      value={value}
                      onChange={(e) => setter(e.target.value.replace(/\D/g, "").slice(0, 2))}
                      className={cn(PANEL_INPUT, "h-8 w-12 rounded-lg px-2 text-center disabled:bg-[#F8F9FA] dark:disabled:bg-surface-sunken")}
                    />
                    <span className="text-xs text-[#5F6672] dark:text-muted-foreground">{label}</span>
                  </span>
                ))}
              </span>
            </div>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <span className={PANEL_LABEL}>Notes required</span>
            <Segmented<NotesRequirementDto>
              label="Notes required"
              value={v.notesRequired}
              options={[
                { value: "NONE", label: "None" },
                { value: "BILLABLE", label: "Billable lines" },
                { value: "ALL", label: "All lines" },
              ]}
              onChange={(n) => set("notesRequired", n)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className={PANEL_LABEL}>Default billable</span>
            <Segmented<"yes" | "no">
              label="Default billable"
              value={v.defaultBillable ? "yes" : "no"}
              options={[
                { value: "yes", label: "Billable" },
                { value: "no", label: "Non-billable" },
              ]}
              onChange={(b) => set("defaultBillable", b === "yes")}
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className={PANEL_LABEL}>People may change billable</span>
            <AdminSwitch
              checked={v.employeesMayOverrideBillable}
              onCheckedChange={(on) => set("employeesMayOverrideBillable", on)}
              label="People may change billable"
            />
          </div>

          <fieldset className="flex flex-col gap-2.5">
            <legend className={cn(PANEL_LABEL, "mb-2.5")}>Approvers</legend>
            {approvers.map((a) => (
              <label key={a.r} className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={v.approverRelations.includes(a.r)}
                  onChange={(e) => toggleRelation(a.r, e.target.checked)}
                  className="mt-[3px] accent-[#2F7EDA]"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-[#0B0D12] dark:text-foreground">{a.label}</span>
                  <span className={HELP}>{a.help}</span>
                </span>
              </label>
            ))}
            {v.approverRelations.length > 1 && (
              <div className="flex flex-col gap-1.5 pt-1">
                <span className="text-[13px] font-medium text-[#2E3440] dark:text-foreground-soft">Approval order</span>
                <Segmented<"PARALLEL" | "SEQUENTIAL">
                  label="Approval order"
                  value={v.approvalMode}
                  options={[
                    { value: "PARALLEL", label: "All at once" },
                    { value: "SEQUENTIAL", label: "One after another" },
                  ]}
                  onChange={(m) => set("approvalMode", m)}
                />
              </div>
            )}
          </fieldset>
          <FieldError message={error ?? undefined} />
        </div>

        <div className="flex justify-end gap-2.5 border-t border-[#E8EAED] px-6 py-4 dark:border-border">
          <DrawerClose type="button" className={cn(SECONDARY_PILL, "text-sm font-medium text-[#0B0D12]")}>
            Cancel
          </DrawerClose>
          <button type="button" className={cn(SOLID_PILL, "text-sm font-medium")} onClick={save} disabled={busy}>
            Save change
          </button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
