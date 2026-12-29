"use client";

import { createContext, useContext, useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { initialsOf, stableColour, stableTint } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import {
  CHIP,
  ISSUE_TYPES,
  PILL,
  PRIORITIES,
  PRIORITY_META,
  TYPE_META,
  TypeIcon,
  statusPillClass,
  type IssueListLook,
} from "./issue-list-parts";
import { MAX_ISSUE_SEARCH_LENGTH, type IssueFilter } from "@/features/issues/types/issue-filter.types";
import { addDays, startOfWeek, toDayString } from "@/shared/lib/day";
import { zonedToday } from "@/shared/lib/org-day";
import { useOrgTimeZone } from "@/shared/hooks/use-org-today";
import { QuickDueFilters, hasQuickDue } from "./quick-due-filters";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";
import { EpicMenuItems } from "./epic-menu-items";
import { LabelMenuItems } from "./label-menu-items";

// Stitch 06's filter row. The four common facets are always-visible pills;
// every value in force shows as its own blue chip with a ×, as 06c draws it;
// the rarer facets live under "+ Filter". Group and Sort sit flush right,
// passed in by the page (the Board, Stitch 07, offers different ones).
//
// Stitch draws this row three ways, and each page follows its own screen:
// 06 (normal-weight pills, a filled caret, tinted mono faces), 07 (medium
// pills, a thin chevron, solid faces, "Group:" outside its pill) and 08 (07's
// pills on a sunken search, a bottom rule, one-letter faces).

const Look = createContext<IssueListLook>("issues");

/** Pills and carets per look; 06's are the defaults. */
const PILL_LOOK: Record<IssueListLook, string> = {
  issues: "",
  board: "font-medium",
  backlog: "gap-1.5 font-medium",
};

export interface FilterOptions {
  statuses: WorkflowStatusDto[];
  members: { userId: string; name: string; avatarUrl: string | null }[];
  /** The first page of the organization's labels, and the filter's labels after it (FILT-29). */
  labels: { id: string; name: string }[];
  /** Set when `labels` was cut at a page: the Labels menu then searches the server. */
  labelSearch?: boolean;
  components: { id: string; name: string }[];
  /** The first page of the project's epics, and the filter's epic after it (PERF-30). */
  epics: { id: string; key: string; title: string }[];
  /** Set when `epics` was cut at a page: the Epic menu then searches this project's epics. */
  epicSearchProjectId?: string;
  sprints: { id: string; name: string; status: string }[];
  /** The `teamId` filter's team name, named as the workspace names it (FILT-25); null when it isn't known. */
  teamName?: string | null;
}

const DUE_LABEL = { TODAY: "Due today", OVERDUE: "Overdue", THIS_WEEK: "Due this week", NONE: "No due date" } as const;

const MENU_LIST = "max-h-72 overflow-y-auto";

/** What the row reads and writes: the filter, and one status ("View all"). */
export interface FilterRowQuery {
  filter: IssueFilter;
  statusId?: string;
}

export function IssueFilterRow<Q extends FilterRowQuery>({
  query,
  options,
  search,
  onSearch,
  onChange,
  onClear,
  trailing,
  epicPill = false,
  look = "issues",
}: {
  query: Q;
  options: FilterOptions;
  search: string;
  onSearch: (text: string) => void;
  onChange: (next: Q) => void;
  onClear: () => void;
  /** Group and Sort, flush right; each page brings its own choices. */
  trailing?: React.ReactNode;
  /** Epic as a pill after Priority instead of under + Filter (Stitch 08). */
  epicPill?: boolean;
  look?: IssueListLook;
}) {
  const { filter } = query;
  const timeZone = useOrgTimeZone();
  const setFilter = (patch: Partial<IssueFilter>) => {
    const next: IssueFilter = { ...filter, ...patch };
    for (const key of Object.keys(next) as (keyof IssueFilter)[]) {
      const value = next[key];
      if (value === undefined || (Array.isArray(value) && value.length === 0)) delete next[key];
    }
    onChange({ ...query, filter: next });
  };
  const toggleIn = (key: "labelIds" | "componentIds", id: string) => {
    const set = new Set(filter[key] ?? []);
    if (!set.delete(id)) set.add(id);
    setFilter({ [key]: [...set] });
  };

  const status = options.statuses.find((s) => s.id === query.statusId);
  const assignee = options.members.find((m) => m.userId === filter.assigneeId);
  // An epic picked from a search is named until the page's own list names it.
  const [pickedEpic, setPickedEpic] = useState<FilterOptions["epics"][number] | null>(null);
  const epic =
    options.epics.find((e) => e.id === filter.epicId) ??
    (pickedEpic?.id === filter.epicId ? pickedEpic : undefined);
  const epicItems = (listClassName: string) => (
    <EpicMenuItems
      projectId={options.epicSearchProjectId ?? null}
      initial={{ epics: options.epics, hasMore: Boolean(options.epicSearchProjectId) }}
      selectedId={filter.epicId}
      onPick={(e) => {
        setPickedEpic(e);
        setFilter({ epicId: e.id });
      }}
      empty="No epics in this project"
      listClassName={listClassName}
      renderItem={(e) => (
        <>
          <span className="font-mono text-xs text-muted-foreground">{e.key}</span>
          <span className="truncate">{e.title}</span>
        </>
      )}
    />
  );
  // Labels picked from a search are named until the page's own list names them.
  const [pickedLabels, setPickedLabels] = useState<FilterOptions["labels"]>([]);
  const labelName = (id: string) =>
    (options.labels.find((l) => l.id === id) ?? pickedLabels.find((l) => l.id === id))?.name;
  const sprint = options.sprints.find((s) => s.id === filter.sprintId);
  const openSprints = options.sprints.filter((s) => s.status !== "COMPLETED");
  const narrowed =
    Boolean(search.trim()) ||
    Object.keys(filter).some((k) => k !== "projectIds") ||
    Boolean(query.statusId);

  return (
    <Look.Provider value={look}>
      <div
        className={cn(
          "flex flex-wrap items-start justify-between gap-3",
          look === "backlog"
            ? "border-b border-border px-4 py-3.5 md:px-6"
            : look === "board"
              ? "px-4 py-6 md:px-8"
              : "px-4 py-4 md:px-8",
        )}
      >
        <div className="flex min-w-48 flex-1 basis-0 flex-wrap items-center gap-2 text-xs">
          <label
            className={cn(
              "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border text-muted-foreground focus-within:border-eagle",
              look === "issues" && "w-48 bg-surface px-3 hover:border-outline-variant",
              look === "board" && "w-[200px] bg-surface px-2.5",
              look === "backlog" && "w-[200px] bg-surface-sunken px-3",
            )}
          >
            {look === "issues" ? (
              <MaterialSymbol name={ms.search_opsz24} size={16} />
            ) : look === "board" ? (
              <MaterialSymbol name={ms.search_wght450} size={16} />
            ) : (
              <MaterialSymbol name={ms.search} size={14} />
            )}
            <input
              type="search"
              value={search}
              maxLength={MAX_ISSUE_SEARCH_LENGTH}
              onChange={(event) => onSearch(event.target.value)}
              placeholder="Search issues"
              aria-label="Search issues"
              className="w-full border-none bg-transparent p-0 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
          </label>

          <Facet label="Type">
            {ISSUE_TYPES.map((type) => (
              <DropdownMenuItem key={type} onSelect={() => setFilter({ type, subtask: undefined })} className="gap-2">
                <TypeIcon type={type} />
                {TYPE_META[type].label}
              </DropdownMenuItem>
            ))}
          </Facet>

          {/* The Backlog has no status narrowing: its sections are sprints. */}
          {options.statuses.length > 0 && (
            <Facet label="Status">
              {options.statuses.map((s) => (
                <DropdownMenuItem key={s.id} onSelect={() => onChange({ ...query, statusId: s.id })}>
                  <span className={cn("rounded-[6px] px-2 py-0.5 text-xs font-medium", statusPillClass(s.color))}>
                    {s.name}
                  </span>
                </DropdownMenuItem>
              ))}
            </Facet>
          )}

          <Facet
            label="Assignee"
            tight
            extra={
              <span className="flex items-center -space-x-1" aria-hidden>
                {options.members.slice(0, 4).map((m) => (
                  <Face
                    key={m.userId}
                    name={m.name}
                    pile
                    className={cn("size-4 text-[8px] font-bold", look === "issues" && "ring-1 ring-surface")}
                  />
                ))}
              </span>
            }
          >
            <div className={MENU_LIST}>
              <DropdownMenuItem onSelect={() => setFilter({ assigneeId: undefined, unassigned: true })} className="gap-2">
                <span className="size-4 rounded-full border border-dashed border-control-off" />
                Unassigned
              </DropdownMenuItem>
              {options.members.map((m) => (
                <DropdownMenuItem
                  key={m.userId}
                  onSelect={() => setFilter({ assigneeId: m.userId, unassigned: undefined })}
                  className="gap-2"
                >
                  <Face name={m.name} className="size-5 text-[9px] font-semibold" />
                  {m.name}
                </DropdownMenuItem>
              ))}
            </div>
          </Facet>

          <Facet label="Priority">
            {PRIORITIES.map((p) => (
              <DropdownMenuItem key={p} onSelect={() => setFilter({ priority: p })} className={cn("gap-1", PRIORITY_META[p].tone)}>
                <MaterialSymbol name={PRIORITY_META[p].icon} size={16} />
                {PRIORITY_META[p].label}
              </DropdownMenuItem>
            ))}
          </Facet>

          {epicPill && options.epics.length > 0 && (
            <Facet label="Epic">{epicItems(cn(MENU_LIST, "max-w-72"))}</Facet>
          )}

          {filter.type && (
            <Chip label={`Type: ${TYPE_META[filter.type].label}`} onRemove={() => setFilter({ type: undefined })}>
              <TypeIcon type={filter.type} size={15} />
              {TYPE_META[filter.type].label}
            </Chip>
          )}
          {filter.subtask && (
            <Chip label="Subtasks filter" onRemove={() => setFilter({ subtask: undefined })}>
              {filter.subtask === "only" ? "Only subtasks" : "No subtasks"}
            </Chip>
          )}
          {status && (
            <Chip label={`Status: ${status.name}`} onRemove={() => onChange({ ...query, statusId: undefined })}>
              {status.name}
            </Chip>
          )}
          {filter.status && (
            <Chip label="Status category" onRemove={() => setFilter({ status: undefined })}>
              {CATEGORY[filter.status]}
            </Chip>
          )}
          {filter.teamId && (
            // Delivery's team rows inside one project land here (FILT-25).
            <Chip
              label={`Team: ${options.teamName ?? "One team"}`}
              onRemove={() => setFilter({ teamId: undefined })}
            >
              {options.teamName ?? "One team"}
            </Chip>
          )}
          {filter.noTeam && !filter.teamId && (
            // Delivery's "No team" row lands here (RP-22).
            <Chip label="Team: No team" onRemove={() => setFilter({ noTeam: undefined })}>
              No team
            </Chip>
          )}
          {filter.openOnly && (
            <Chip label="Open only" onRemove={() => setFilter({ openOnly: undefined })}>
              Open
            </Chip>
          )}
          {(assignee || filter.unassigned) && (
            <Chip
              label={`Assignee: ${assignee?.name ?? "Unassigned"}`}
              onRemove={() => setFilter({ assigneeId: undefined, unassigned: undefined })}
            >
              {assignee ? (
                <Face name={assignee.name} className="size-4 text-[9px] font-semibold ring-1 ring-surface" />
              ) : (
                <span className="size-4 rounded-full border border-dashed border-accent/60" />
              )}
              {assignee ? shortName(assignee.name) : "Unassigned"}
            </Chip>
          )}
          {filter.priority && (
            <Chip label={`Priority: ${PRIORITY_META[filter.priority].label}`} onRemove={() => setFilter({ priority: undefined })}>
              <span className={PRIORITY_META[filter.priority].tone}>
                <MaterialSymbol name={PRIORITY_META[filter.priority].icon} size={15} />
              </span>
              {PRIORITY_META[filter.priority].label}
            </Chip>
          )}
          {(filter.labelIds ?? []).map((id) => (
            <Chip key={id} label="Label" onRemove={() => toggleIn("labelIds", id)}>
              {labelName(id) ?? "Label"}
            </Chip>
          ))}
          {(filter.componentIds ?? []).map((id) => (
            <Chip key={id} label="Component" onRemove={() => toggleIn("componentIds", id)}>
              {options.components.find((c) => c.id === id)?.name ?? "Component"}
            </Chip>
          ))}
          {filter.epicId && (
            <Chip label="Epic" onRemove={() => setFilter({ epicId: undefined })}>
              {epic ? epic.title : "Epic"}
            </Chip>
          )}
          {filter.sprintId && (
            <Chip label="Sprint" onRemove={() => setFilter({ sprintId: undefined })}>
              {sprint?.name ?? "Sprint"}
            </Chip>
          )}
          {filter.blocked !== undefined && (
            <Chip label="Blocked" onRemove={() => setFilter({ blocked: undefined })}>
              {filter.blocked ? "Blocked" : "Not blocked"}
            </Chip>
          )}
          {filter.due && !(look === "issues" && hasQuickDue(filter)) && (
            <Chip label="Due" onRemove={() => setFilter({ due: undefined })}>
              {DUE_LABEL[filter.due]}
            </Chip>
          )}
          {(filter.dueFrom || filter.dueTo) && !filter.due && (
            <Chip label="Due dates" onRemove={() => setFilter({ dueFrom: undefined, dueTo: undefined })}>
              Due {filter.dueFrom ?? "…"} – {filter.dueTo ?? "…"}
            </Chip>
          )}
          {(filter.startFrom || filter.startTo) && (
            <Chip label="Start dates" onRemove={() => setFilter({ startFrom: undefined, startTo: undefined })}>
              {filter.startFrom && filter.startFrom === filter.startTo
                ? `Starts ${filter.startFrom}`
                : `Starts ${filter.startFrom ?? "…"} – ${filter.startTo ?? "…"}`}
            </Chip>
          )}
          {(filter.completedFrom || filter.completedTo) && (
            <Chip label="Completed dates" onRemove={() => setFilter({ completedFrom: undefined, completedTo: undefined })}>
              Completed {filter.completedFrom ?? "…"} – {filter.completedTo ?? "…"}
            </Chip>
          )}
          {filter.parentId && (
            <Chip label="Parent" onRemove={() => setFilter({ parentId: undefined })}>
              Subtasks of one issue
            </Chip>
          )}
          {filter.hasEstimate !== undefined && (
            <Chip label="Estimate" onRemove={() => setFilter({ hasEstimate: undefined })}>
              {filter.hasEstimate ? "Estimated" : "No estimate"}
            </Chip>
          )}
          {(filter.customFields?.length ?? 0) > 0 && (
            <Chip label="Custom fields" onRemove={() => setFilter({ customFields: undefined })}>
              {filter.customFields!.length} field {filter.customFields!.length === 1 ? "filter" : "filters"}
            </Chip>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(
                  "flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-dashed bg-surface text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                  look === "issues" &&
                    "border-outline-variant px-2.5 hover:border-muted-foreground hover:text-foreground",
                  look === "board" &&
                    "border-[#C6D1D7] px-3 font-medium hover:border-brand hover:text-accent dark:border-outline-variant",
                  look === "backlog" &&
                    "gap-1.5 border-outline-variant px-3 font-medium hover:bg-surface-sunken hover:text-foreground",
                )}
              >
                {look === "issues" ? (
                  <MaterialSymbol name={ms.add_opsz24} size={16} />
                ) : look === "board" ? (
                  <MaterialSymbol name={ms.add_wght450} size={14} />
                ) : (
                  <MaterialSymbol name={ms.add_wght600} size={12} />
                )}
                Filter
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              {options.labels.length > 0 && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>Labels</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <LabelMenuItems
                      initial={{ items: options.labels, hasMore: Boolean(options.labelSearch) }}
                      selectedIds={filter.labelIds ?? []}
                      onToggle={(l) => {
                        setPickedLabels((known) => (known.some((k) => k.id === l.id) ? known : [...known, { id: l.id, name: l.name }]));
                        toggleIn("labelIds", l.id);
                      }}
                      listClassName={MENU_LIST}
                    />
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {!epicPill && options.epics.length > 0 && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>Epic</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="max-w-72">{epicItems(MENU_LIST)}</DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {openSprints.length > 0 && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>Sprint</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className={MENU_LIST}>
                    {openSprints.map((s) => (
                      <DropdownMenuItem key={s.id} onSelect={() => setFilter({ sprintId: s.id })}>
                        {s.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {options.components.length > 0 && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>Component</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className={MENU_LIST}>
                    {options.components.map((c) => (
                      <DropdownMenuCheckboxItem
                        key={c.id}
                        checked={(filter.componentIds ?? []).includes(c.id)}
                        onSelect={(event) => event.preventDefault()}
                        onCheckedChange={() => toggleIn("componentIds", c.id)}
                      >
                        {c.name}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Blocked</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuItem onSelect={() => setFilter({ blocked: true })}>Blocked</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setFilter({ blocked: false })}>Not blocked</DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Due date</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {(Object.keys(DUE_LABEL) as (keyof typeof DUE_LABEL)[]).map((d) => (
                    <DropdownMenuItem
                      key={d}
                      onSelect={() => setFilter({ due: d, dueFrom: undefined, dueTo: undefined })}
                    >
                      {DUE_LABEL[d]}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Start date</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {/* 04_issues BR-20: "started today" as exact days, as dueFrom/dueTo,
                      on the organization's clock (ADR-0095), read at the click. */}
                  <DropdownMenuItem
                    onSelect={() => {
                      const today = toDayString(zonedToday(timeZone));
                      setFilter({ startFrom: today, startTo: today });
                    }}
                  >
                    Starts today
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      const monday = startOfWeek(zonedToday(timeZone));
                      setFilter({ startFrom: toDayString(monday), startTo: toDayString(addDays(monday, 6)) });
                    }}
                  >
                    Starts this week
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setFilter({ type: undefined, subtask: "exclude" })}>
                Hide subtasks
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {look === "issues" && (
            <QuickDueFilters
              filter={filter}
              onChange={(next) => onChange({ ...query, filter: next })}
              pill={PILL}
              on={cn(CHIP, "pr-3")}
            />
          )}

          {narrowed && (
            <button
              type="button"
              onClick={onClear}
              className={cn(
                "shrink-0 whitespace-nowrap rounded text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                look === "backlog" ? "h-8 px-2.5" : look === "board" ? "h-8 px-2" : "px-2",
              )}
            >
              Clear
            </button>
          )}
        </div>

        <div
          className={cn(
            "flex shrink-0 items-center whitespace-nowrap text-xs text-foreground-soft",
            look === "issues" ? "gap-2" : "gap-3",
          )}
        >
          {trailing}
        </div>
      </div>
    </Look.Provider>
  );
}

/**
 * Stitch 06 and 07's "Group: Status" and "Sort: Rank" pills, each a menu.
 * The Issues page and the Board offer different choices in the same control.
 */
export function ChoiceMenu<T extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: T;
  choices: readonly { value: T; short: string; long?: string }[];
  onChange: (value: T) => void;
}) {
  const current = choices.find((c) => c.value === value);
  const look = useContext(Look);
  const menu = (trigger: React.ReactNode) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {choices.map((choice) => (
          <DropdownMenuItem
            key={choice.value}
            onSelect={() => onChange(choice.value)}
            className={cn(choice.value === value && "font-semibold")}
          >
            {choice.long ?? choice.short}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  // Stitch 07 writes "Group:" beside the pill, and the pill holds the value.
  if (look !== "issues") {
    return (
      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        <span>{label}:</span>
        {menu(
          <button
            type="button"
            // The label sits outside the pill, so the button carries it for screen readers.
            aria-label={`${label}: ${current?.short ?? value}`}
            className={cn(PILL, "px-2.5 font-medium text-foreground")}
          >
            <span>{current?.short ?? value}</span>
            <Caret />
          </button>,
        )}
      </div>
    );
  }
  return menu(
    <button type="button" className={cn(PILL, "px-2.5")}>
      <span className="text-muted-foreground">{label}:</span>
      <span className="font-medium">{current?.short ?? value}</span>
      <Caret />
    </button>,
  );
}

const CATEGORY = { TODO: "To do", IN_PROGRESS: "In progress", IN_REVIEW: "In review", DONE: "Done" } as const;

/** "Rohit Mehta" → "Rohit M.", as 06c writes a person on a chip. */
function shortName(name: string): string {
  const words = name.trim().split(/\s+/);
  return words.length > 1 ? `${words[0]} ${words[words.length - 1]![0]}.` : name;
}

function Caret() {
  const look = useContext(Look);
  return (
    <span className="text-muted-foreground">
      {look === "issues" ? (
        <MaterialSymbol name={ms.arrow_drop_down_opsz24} size={16} />
      ) : look === "board" ? (
        <MaterialSymbol name={ms.expand_more_wght450} size={14} />
      ) : (
        <MaterialSymbol name={ms.expand_more} size={12} />
      )}
    </span>
  );
}

/**
 * A person's initials on their colour. 06 draws a tint with mono ink; 07 and
 * 08 a solid ground with white letters, and 08's facepile only the first.
 */
function Face({ name, className, pile = false }: { name: string; className: string; pile?: boolean }) {
  const look = useContext(Look);
  const initials = initialsOf(name);
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full",
        look === "issues" ? cn("font-mono", stableTint(name)) : cn(stableColour(name), "text-white"),
        className,
      )}
    >
      {pile && look === "backlog" ? [...initials][0] : initials}
    </span>
  );
}

function Facet({
  label,
  extra,
  tight = false,
  children,
}: {
  label: string;
  extra?: React.ReactNode;
  tight?: boolean;
  children: React.ReactNode;
}) {
  const look = useContext(Look);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            PILL,
            PILL_LOOK[look],
            tight && (look === "issues" ? "gap-1.5 px-2.5" : look === "board" ? "gap-1.5 pl-3 pr-2.5" : "gap-2"),
          )}
        >
          <span>{label}</span>
          {extra}
          <Caret />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

function Chip({
  label,
  onRemove,
  children,
}: {
  label: string;
  onRemove: () => void;
  children: React.ReactNode;
}) {
  const look = useContext(Look);
  if (look === "board") {
    // Stitch 07's chip: even padding, a paler line, and a bold "×" in a 16px disc.
    return (
      <span className={cn(CHIP, "gap-1.5 border-[#D0E2FB] px-3 dark:border-accent/30")}>
        {children}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${label}`}
          className="flex size-4 items-center justify-center rounded-full text-xs font-bold hover:bg-accent-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          ×
        </button>
      </span>
    );
  }
  return (
    <span className={CHIP}>
      {children}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label}`}
        className="ml-0.5 rounded-full hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <MaterialSymbol name={ms.close_opsz24} size={14} />
      </button>
    </span>
  );
}
