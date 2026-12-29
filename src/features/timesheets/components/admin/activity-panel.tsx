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
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { ICON_BUTTON, PillSelect } from "@/shared/components/settings/settings-parts";
import { FieldError } from "@/features/admin/components/admin-parts";
import { TimesheetAdminApiError, timesheetAdminApi, type ArchivedClash } from "@/features/timesheets/api/timesheet-admin-api";
import type {
  AdminActivitiesDto,
  AdminActivityCategoryDto,
  AdminActivityDto,
} from "@/features/timesheets/types/timesheet-admin.types";
import {
  BILLABLE_OPTIONS,
  GREY_CHIP,
  HELP,
  PANEL_INPUT,
  PANEL_LABEL,
  SECONDARY_PILL,
  SOLID_PILL,
  Segmented,
  TEXT_ACTION,
  fromBillableKey,
  toBillableKey,
} from "@/features/timesheets/components/admin/timesheet-admin-parts";

type Team = AdminActivitiesDto["teams"][number];

// 30b: the 480px edit panel over the list (39 §5.1). Changes apply to time
// logged from now on; submitted weeks keep their rules (39 BR-5).

function descendants(teams: Team[], ids: string[]): Team[] {
  const out: Team[] = [];
  const queue = [...ids];
  while (queue.length > 0) {
    const parent = queue.shift();
    for (const t of teams) {
      if (t.parentTeamId === parent && !ids.includes(t.id) && !out.some((o) => o.id === t.id)) {
        out.push(t);
        queue.push(t.id);
      }
    }
  }
  return out;
}

function visibilityHelp(teams: Team[], ids: string[]): string {
  const chosen = teams.filter((t) => ids.includes(t.id));
  if (chosen.length === 0) return "Choose the teams that see it in Add row.";
  const names = chosen.map((t) => t.name).join(", ");
  const subs = descendants(teams, ids);
  return subs.length === 0
    ? `Members of ${names} see it.`
    : `Members of ${names} and ${subs.length === 1 ? "its sub-team" : "their sub-teams"} (${subs.map((t) => t.name).join(", ")}) see it.`;
}

export function ActivityPanel({
  activity,
  categories,
  teams,
  onClose,
  onSaved,
  onArchive,
}: {
  /** null = a new activity. */
  activity: AdminActivityDto | null;
  categories: AdminActivityCategoryDto[];
  teams: Team[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onArchive: (a: AdminActivityDto) => void;
}) {
  const live = categories.filter((c) => !c.archived);
  const [name, setName] = useState(activity?.name ?? "");
  const [categoryId, setCategoryId] = useState(activity?.categoryId ?? live[0]?.id ?? "");
  const [description, setDescription] = useState(activity?.description ?? "");
  const [billable, setBillable] = useState(toBillableKey(activity?.billable ?? null));
  const [notes, setNotes] = useState(activity?.notesRequired ?? false);
  const [project, setProject] = useState(activity?.requiresProject ?? false);
  const [client, setClient] = useState(activity?.requiresClient ?? false);
  const [allTeams, setAllTeams] = useState(activity?.visibleToAllTeams ?? true);
  const [teamIds, setTeamIds] = useState<string[]>(activity?.teams.map((t) => t.id) ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ field: "name" | "teams" | "form"; message: string } | null>(null);
  const [clash, setClash] = useState<ArchivedClash | null>(null);
  const ids = useId();

  async function save() {
    if (!name.trim()) return setError({ field: "name", message: "Name is required" });
    if (!allTeams && teamIds.length === 0) return setError({ field: "teams", message: "Choose at least one team." });
    setSaving(true);
    setError(null);
    setClash(null);
    const fields = {
      name: name.trim(),
      categoryId,
      description: description.trim() || null,
      billable: fromBillableKey(billable),
      notesRequired: notes,
      requiresProject: project,
      requiresClient: client,
      visibleToAllTeams: allTeams,
      teamIds: allTeams ? [] : teamIds,
    };
    try {
      if (activity) await timesheetAdminApi.updateActivity(activity.id, fields);
      else await timesheetAdminApi.createActivity(fields);
      await onSaved();
      toast.success(activity ? "Activity saved" : `${fields.name} added`);
      onClose();
    } catch (e) {
      if (e instanceof TimesheetAdminApiError && e.status === 409) {
        setError({ field: "name", message: e.message });
        setClash(e.archived);
      } else setError({ field: "form", message: e instanceof Error ? e.message : "Couldn't save it." });
    } finally {
      setSaving(false);
    }
  }

  async function restoreClash() {
    if (!clash) return;
    setSaving(true);
    try {
      await timesheetAdminApi.updateActivity(clash.id, { archived: false });
      await onSaved();
      toast.success(`${clash.name} restored`);
      onClose();
    } catch (e) {
      setError({ field: "form", message: e instanceof Error ? e.message : "Couldn't restore it." });
    } finally {
      setSaving(false);
    }
  }

  const unchosen = teams.filter((t) => !teamIds.includes(t.id));

  return (
    <Drawer open onOpenChange={(o) => !o && onClose()}>
      <DrawerContent
        closeButton={false}
        overlayClassName="bg-[rgba(11,13,18,0.4)]"
        className="w-[480px] max-w-[100vw] border-l border-[#E8EAED] bg-surface shadow-none duration-200 motion-reduce:animate-none dark:border-border"
      >
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
          <div className="flex items-center justify-between">
            <DrawerTitle className="text-xl font-semibold leading-[1.25] text-[#0B0D12] dark:text-foreground">
              {activity ? "Edit activity" : "New activity"}
            </DrawerTitle>
            <DrawerDescription className="sr-only">
              Name, category, billable, what it requires and who sees it.
            </DrawerDescription>
            <DrawerClose aria-label="Close panel" className={cn(ICON_BUTTON, "size-8")}>
              <MaterialSymbol name={ms.close} size={20} />
            </DrawerClose>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-name`} className={PANEL_LABEL}>
              Name
            </label>
            <input
              id={`${ids}-name`}
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={error?.field === "name" || undefined}
              aria-describedby={error?.field === "name" ? `${ids}-name-error` : undefined}
              className={PANEL_INPUT}
              autoFocus
            />
            <FieldError id={`${ids}-name-error`} message={error?.field === "name" ? error.message : undefined} />
            {clash && (
              <button type="button" onClick={restoreClash} disabled={saving} className={cn(TEXT_ACTION, "self-start text-[#1C6EC9] dark:text-primary-ink")}>
                <MaterialSymbol name={ms.unarchive} size={16} />
                Restore {clash.name}
              </button>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-category`} className={PANEL_LABEL}>
              Category
            </label>
            <PillSelect
              id={`${ids}-category`}
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              icon={ms.expand_more}
              iconSize={18}
              className="w-full"
              iconClassName="right-3 text-[#5F6672] dark:text-muted-foreground"
              selectClassName={cn(PANEL_INPUT, "rounded-[10px] pr-9 font-normal")}
            >
              {live.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </PillSelect>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-description`} className={PANEL_LABEL}>
              Description
            </label>
            <textarea
              id={`${ids}-description`}
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={cn(PANEL_INPUT, "h-auto resize-none py-2.5 leading-[1.45]")}
            />
          </div>

          <div className="flex flex-col gap-2">
            <span className={PANEL_LABEL} id={`${ids}-billable`}>
              Billable
            </span>
            <Segmented label="Billable" value={billable} options={BILLABLE_OPTIONS} onChange={setBillable} />
            <p className={HELP}>
              Inherit uses the project&apos;s default, then the client&apos;s, then the policy&apos;s.
            </p>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className={cn(PANEL_LABEL, "mb-2")}>Requires</legend>
            <div className="flex gap-5">
              {(
                [
                  ["Notes", notes, setNotes],
                  ["Project", project, setProject],
                  ["Client", client, setClient],
                ] as const
              ).map(([label, on, set]) => (
                <label key={label} className="inline-flex items-center gap-2 text-[13px] text-[#2E3440] dark:text-foreground-soft">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) => set(e.target.checked)}
                    className="size-4 rounded accent-[#2F7EDA]"
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-2.5">
            <legend className={cn(PANEL_LABEL, "mb-2.5")}>Visible to</legend>
            <div className="flex flex-col gap-2">
              {(
                [
                  [true, "All teams"],
                  [false, "Selected teams"],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={label}
                  className={cn(
                    "inline-flex items-center gap-2 text-[13px]",
                    allTeams === value
                      ? "font-medium text-[#0B0D12] dark:text-foreground"
                      : "text-[#2E3440] dark:text-foreground-soft",
                  )}
                >
                  <input
                    type="radio"
                    name={`${ids}-visible`}
                    checked={allTeams === value}
                    onChange={() => setAllTeams(value)}
                    className="size-4 accent-[#2F7EDA]"
                  />
                  {label}
                </label>
              ))}
            </div>
            {!allTeams && (
              <>
                <div className="flex flex-wrap items-center gap-2.5">
                  {teams
                    .filter((t) => teamIds.includes(t.id))
                    .map((t) => (
                      <span key={t.id} className={cn(GREY_CHIP, "items-center gap-1.5 px-2.5 py-1")}>
                        <MaterialSymbol name={ms.groups} size={15} className="text-[#5F6672] dark:text-muted-foreground" />
                        {t.name}
                        <button
                          type="button"
                          aria-label={`Remove ${t.name}`}
                          onClick={() => setTeamIds((prev) => prev.filter((x) => x !== t.id))}
                          className="rounded-full text-[#5F6672] hover:text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground"
                        >
                          <MaterialSymbol name={ms.close} size={14} />
                        </button>
                      </span>
                    ))}
                  {unchosen.length > 0 && (
                    <Popover>
                      <PopoverTrigger className="rounded text-[13px] font-semibold text-[#1C6EC9] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-primary-ink">
                        + Add team
                      </PopoverTrigger>
                      <PopoverContent align="start" className="max-h-64 w-60 overflow-y-auto p-1">
                        {unchosen.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setTeamIds((prev) => [...prev, t.id])}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] text-[#2E3440] hover:bg-[#F1F3F5] focus-visible:bg-[#F1F3F5] focus-visible:outline-none dark:text-foreground-soft dark:hover:bg-muted"
                          >
                            <MaterialSymbol name={ms.groups} size={16} className="text-[#5F6672] dark:text-muted-foreground" />
                            {t.name}
                          </button>
                        ))}
                      </PopoverContent>
                    </Popover>
                  )}
                </div>
                <p className={HELP}>{visibilityHelp(teams, teamIds)}</p>
                <FieldError message={error?.field === "teams" ? error.message : undefined} />
              </>
            )}
          </fieldset>

          <div className="flex items-start gap-2.5 rounded-[10px] bg-[#F8F9FA] p-3 dark:bg-surface-sunken">
            <MaterialSymbol name={ms.info} size={18} className="mt-px text-[#5F6672] dark:text-muted-foreground" />
            <span className="text-xs leading-[1.45] text-[#2E3440] dark:text-foreground-soft">
              Changes apply to time logged from now on. Submitted weeks keep their rules.
            </span>
          </div>
          <FieldError message={error?.field === "form" ? error.message : undefined} />
        </div>

        <div className="flex items-center justify-between border-t border-[#E8EAED] px-6 py-4 dark:border-border">
          {activity && !activity.archived ? (
            <button type="button" className={TEXT_ACTION} onClick={() => onArchive(activity)}>
              <MaterialSymbol name={ms.inventory_2} size={18} />
              Archive activity
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2.5">
            <DrawerClose type="button" className={SECONDARY_PILL}>
              Cancel
            </DrawerClose>
            <button type="button" className={SOLID_PILL} onClick={save} disabled={saving || !categoryId}>
              {activity ? "Save changes" : "Create activity"}
            </button>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
