"use client";

import type { FilterNamesDto } from "@/features/saved-views/types/saved-view.types";
import { useEffect, useMemo, useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { ProjectKeyChip } from "@/shared/components/ui/project-key-chip";
import { cn } from "@/shared/lib/utils";
import { MAX_ISSUE_SEARCH_LENGTH, type IssueFilter } from "@/features/issues/types/issue-filter.types";
import { QuickDueFilters, hasQuickDue } from "@/features/issues/components/quick-due-filters";
import { ISSUE_SORTS } from "@/features/issues/types/issue-sort.types";
import { ISSUE_TYPES, TYPE_META, TypeIcon } from "@/features/issues/components/issue-list-parts";
import type { SavedViewGroupDto, SavedViewSortDto } from "@/features/saved-views/types/saved-view.types";
import { usePeopleSearch } from "@/features/people/hooks/use-people-search";

// Stitch 13's filter row (ADR-0069 §4, §7): search, Project, Type and Assignee
// pills, a blue chip with × for every other filter in force, "+ More filters"
// for the rest, and Sort flush right.
//
// The Timeline (Stitch 14) and the Calendar (Stitch 15) draw the same controls
// as a squarer toolbar, so the shapes are picked by `look` and the default
// stays Stitch 13's.

export interface ProjectOption {
  id: string;
  key: string;
  name: string;
}

export interface PersonOption {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export const PILL =
  "inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-border bg-surface px-3 text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus data-[state=open]:bg-surface-sunken";

const CHIP =
  "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-accent-tint px-3 text-[13px] font-medium text-accent";

export type FilterRowLook = "pill" | "toolbar" | "calendar";

const SQUARE =
  "inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg border border-border bg-surface text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus data-[state=open]:bg-surface-sunken";

interface LookStyle {
  pill: string;
  more: string;
  chip: string;
  caret: number;
  search: { width: string; padding: string };
}

const LOOKS: Record<FilterRowLook, LookStyle> = {
  pill: {
    pill: PILL,
    more: "inline-flex h-8 shrink-0 items-center gap-0.5 rounded-full px-2 text-[13px] font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
    chip: CHIP,
    caret: 16,
    search: { width: "", padding: "" },
  },
  // Stitch 14: 180px search, px-3 pills, a bordered "+ More filters".
  toolbar: {
    pill: cn(SQUARE, "gap-1 px-3"),
    more: cn(SQUARE, "px-3"),
    chip: CHIP,
    caret: 15,
    search: { width: "w-[180px]", padding: "pl-8 pr-2.5" },
  },
  // Stitch 15: 170px search, px-2.5 pills, and the chip last in 12/600.
  calendar: {
    pill: cn(SQUARE, "gap-1 px-2.5"),
    more: cn(SQUARE, "px-2.5"),
    chip: "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-accent-tint px-2.5 text-[12px] font-semibold text-accent",
    caret: 15,
    search: { width: "w-[170px]", padding: "pl-8 pr-2.5" },
  },
};

export const SORT_TEXT: Record<SavedViewSortDto, string> = {
  UPDATED_DESC: "Updated ↓",
  UPDATED_ASC: "Updated ↑",
  CREATED_DESC: "Created ↓",
  CREATED_ASC: "Created ↑",
  DUE_DATE_ASC: "Due ↑",
  DUE_DATE_DESC: "Due ↓",
  PRIORITY_DESC: "Priority ↓",
  PRIORITY_ASC: "Priority ↑",
  KEY_ASC: "Key ↑",
  KEY_DESC: "Key ↓",
};

const SORT_LONG: Record<SavedViewSortDto, string> = {
  UPDATED_DESC: "Recently updated",
  UPDATED_ASC: "Least recently updated",
  CREATED_DESC: "Newest first",
  CREATED_ASC: "Oldest first",
  DUE_DATE_ASC: "Due soonest",
  DUE_DATE_DESC: "Due latest",
  PRIORITY_DESC: "Highest priority first",
  PRIORITY_ASC: "Lowest priority first",
  KEY_ASC: "Key, A to Z",
  KEY_DESC: "Key, Z to A",
};

/** The workspace's Group pill (ADR-0099), the project page's words. */
const GROUP_TEXT: Record<SavedViewGroupDto | "none", string> = {
  none: "None",
  assignee: "Assignee",
  priority: "Priority",
};

const STATUS_TEXT = {
  TODO: "To Do",
  IN_PROGRESS: "In Progress",
  IN_REVIEW: "In Review",
  DONE: "Done",
} as const;

const PRIORITY_TEXT = {
  HIGHEST: "Highest",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
  LOWEST: "Lowest",
} as const;

const DUE_TEXT = { TODAY: "Due today", OVERDUE: "Overdue", THIS_WEEK: "Due this week", NONE: "No due date" } as const;

function dayText(value: string): string {
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function rangeText(from?: string, to?: string, word = "Due"): string {
  if (from && to) return from === to ? `${word} ${dayText(from)}` : `${word} ${dayText(from)} to ${dayText(to)}`;
  return from ? `${word} from ${dayText(from)}` : `${word} until ${dayText(to!)}`;
}

/** One removable chip per filter in force, outside the three pills. */
export interface FilterChipSpec {
  id: string;
  label: string;
  clear: (filter: IssueFilter) => IssueFilter;
}

function without(filter: IssueFilter, ...keys: (keyof IssueFilter)[]): IssueFilter {
  const next = { ...filter };
  for (const key of keys) delete next[key];
  return next;
}

/**
 * The chips for what is on, in a fixed order. Exported so the save dialog's
 * "What gets saved" lists the same words the row shows.
 */
export function filterChips(
  filter: IssueFilter,
  people: PersonOption[],
  currentUserId: string,
  names?: FilterNamesDto,
): FilterChipSpec[] {
  const chips: FilterChipSpec[] = [];
  // A report's link reads every active project (BR-2b, ADR-0098); clearing it
  // returns to the viewer's own projects.
  if (filter.scope === "all") chips.push({ id: "scope", label: "All active projects", clear: (f) => without(f, "scope") });
  if (filter.type) chips.push({ id: "type", label: `Type: ${TYPE_META[filter.type].label}`, clear: (f) => without(f, "type") });
  if (filter.subtask === "only") chips.push({ id: "subtask", label: "Subtasks only", clear: (f) => without(f, "subtask") });
  if (filter.subtask === "exclude") chips.push({ id: "subtask", label: "No subtasks", clear: (f) => without(f, "subtask") });
  if (filter.openOnly) chips.push({ id: "openOnly", label: "Open only", clear: (f) => without(f, "openOnly") });
  if (filter.status) chips.push({ id: "status", label: `Status: ${STATUS_TEXT[filter.status]}`, clear: (f) => without(f, "status") });
  if (filter.priority) chips.push({ id: "priority", label: `Priority: ${PRIORITY_TEXT[filter.priority]}`, clear: (f) => without(f, "priority") });
  if (filter.assigneeId || filter.unassigned) {
    chips.push({
      id: "assignee",
      label: `Assignee: ${assigneeText(filter, people, currentUserId, names)}`,
      clear: (f) => without(f, "assigneeId", "unassigned"),
    });
  }
  // BR-14b: Home's Reported by me and Mentioned "View all" land here.
  if (filter.reporterId) {
    const who = personText(filter.reporterId, people, currentUserId, names);
    chips.push({ id: "reporter", label: who === "Me" ? "Reported by me" : `Reporter: ${who}`, clear: (f) => without(f, "reporterId") });
  }
  if (filter.mentionedUserId) {
    const who = personText(filter.mentionedUserId, people, currentUserId, names);
    chips.push({ id: "mentioned", label: who === "Me" ? "Mentions me" : `Mentions: ${who}`, clear: (f) => without(f, "mentionedUserId") });
  }
  if (filter.due) chips.push({ id: "due", label: DUE_TEXT[filter.due], clear: (f) => without(f, "due", "dueFrom", "dueTo") });
  else if (filter.dueFrom || filter.dueTo) {
    chips.push({ id: "due", label: rangeText(filter.dueFrom, filter.dueTo), clear: (f) => without(f, "dueFrom", "dueTo") });
  }
  if (filter.startFrom || filter.startTo) {
    chips.push({ id: "start", label: rangeText(filter.startFrom, filter.startTo, "Starts"), clear: (f) => without(f, "startFrom", "startTo") });
  }
  // 04_issues BR-18: Home's Completed card lands here.
  if (filter.completedFrom || filter.completedTo) {
    chips.push({
      id: "completed",
      label: rangeText(filter.completedFrom, filter.completedTo, "Completed"),
      clear: (f) => without(f, "completedFrom", "completedTo"),
    });
  }
  if (filter.blocked !== undefined) chips.push({ id: "blocked", label: filter.blocked ? "Blocked" : "Not blocked", clear: (f) => without(f, "blocked") });
  if (filter.hasEstimate !== undefined) {
    chips.push({ id: "estimate", label: filter.hasEstimate ? "Estimated" : "No estimate", clear: (f) => without(f, "hasEstimate") });
  }
  // These arrive only by link or a saved view: no pill picks them, so the
  // chip names them (audit I-19). An id the viewer can't see keeps the
  // neutral wording rather than a name it mustn't learn.
  if (filter.sprintId) {
    const name = names?.sprints[filter.sprintId];
    chips.push({ id: "sprint", label: name ? `Sprint: ${name}` : "One sprint", clear: (f) => without(f, "sprintId") });
  }
  if (filter.teamId) {
    const name = names?.teams[filter.teamId];
    chips.push({ id: "team", label: name ? `Team: ${name}` : "One team", clear: (f) => without(f, "teamId") });
  } else if (filter.noTeam) {
    // Delivery's "No team" row opens this (RP-22); `teamId` wins over it.
    chips.push({ id: "team", label: "Team: No team", clear: (f) => without(f, "noTeam") });
  }
  if (filter.epicId) {
    const name = names?.issues[filter.epicId];
    chips.push({ id: "epic", label: name ? `Epic: ${name}` : "One epic", clear: (f) => without(f, "epicId") });
  }
  if (filter.noEpic) chips.push({ id: "noEpic", label: "No epic", clear: (f) => without(f, "noEpic") });
  if (filter.parentId) {
    const name = names?.issues[filter.parentId];
    chips.push({
      id: "parent",
      label: name ? `Subtasks of ${name}` : "Subtasks of one issue",
      clear: (f) => without(f, "parentId"),
    });
  }
  if (filter.labelIds?.length) {
    chips.push({ id: "labels", label: namedList("Label", "Labels", filter.labelIds, names?.labels), clear: (f) => without(f, "labelIds") });
  }
  if (filter.componentIds?.length) {
    chips.push({
      id: "components",
      label: namedList("Component", "Components", filter.componentIds, names?.components),
      clear: (f) => without(f, "componentIds"),
    });
  }
  if (filter.customFields?.length) {
    chips.push({ id: "fields", label: `Fields (${filter.customFields.length})`, clear: (f) => without(f, "customFields") });
  }
  return chips;
}

/** "Label: backend", "Labels: backend, api", or a count when any is unnamed. */
function namedList(
  one: string,
  many: string,
  ids: string[],
  names: Record<string, string> | undefined,
): string {
  const named = ids.map((id) => names?.[id]);
  if (named.some((n) => n === undefined)) return `${many} (${ids.length})`;
  const list = named as string[];
  if (list.length === 1) return `${one}: ${list[0]}`;
  if (list.length <= 3) return `${many}: ${list.join(", ")}`;
  return `${many}: ${list.slice(0, 2).join(", ")} +${list.length - 2}`;
}

// A person outside the picker's own list (a report link reading every active
// project, FILT-20) is named from the directory the server looked up.
function personText(userId: string, people: PersonOption[], currentUserId: string, names?: FilterNamesDto): string {
  if (userId === currentUserId) return "Me";
  return people.find((p) => p.id === userId)?.name ?? names?.people[userId] ?? "One person";
}

function assigneeText(filter: IssueFilter, people: PersonOption[], currentUserId: string, names?: FilterNamesDto): string {
  if (filter.unassigned && !filter.assigneeId) return "Unassigned";
  return personText(filter.assigneeId ?? "", people, currentUserId, names);
}

export function projectText(filter: IssueFilter, projects: ProjectOption[]): string {
  const ids = filter.projectIds ?? [];
  if (ids.length === 0) return `All (${projects.length})`;
  if (ids.length === 1) return projects.find((p) => p.id === ids[0])?.key ?? "One project";
  return `${ids.length} projects`;
}

export function WorkspaceFilterRow({
  filter,
  sort,
  projects,
  people,
  currentUserId,
  onChange,
  onSort,
  group,
  onGroup,
  moreFilters,
  moreOpen,
  onMoreOpenChange,
  after,
  end,
  look = "pill",
  className,
  names,
  onPersonPicked,
}: {
  /** What the filter's sprint, team, epic, label, component and people ids are called. */
  names?: FilterNamesDto;
  /** Someone picked from the directory, so the page can keep naming them. */
  onPersonPicked?: (person: PersonOption) => void;
  filter: IssueFilter;
  /** Omitted on a one-project page (the Timeline): no Sort pill. */
  sort?: SavedViewSortDto;
  /** Omitted on a one-project page: no Project pill. */
  projects?: ProjectOption[];
  people: PersonOption[];
  currentUserId: string;
  onChange: (next: IssueFilter) => void;
  onSort?: (next: SavedViewSortDto) => void;
  /** Omitted where the list can't be grouped: no Group pill (ADR-0099). */
  group?: SavedViewGroupDto | null;
  onGroup?: (next: SavedViewGroupDto | null) => void;
  /** The panel behind "+ More filters". */
  moreFilters: React.ReactNode;
  moreOpen: boolean;
  onMoreOpenChange: (open: boolean) => void;
  /** Inline after "+ More filters" (the Timeline's conflict pill). */
  after?: React.ReactNode;
  /** Right-aligned controls, after Sort. */
  end?: React.ReactNode;
  /** `pill` is Stitch 13; `toolbar` Stitch 14's Timeline; `calendar` Stitch 15. */
  look?: FilterRowLook;
  className?: string;
}) {
  const style = LOOKS[look];
  const quickDue = look === "pill";
  // A quick window that is on shows as pressed; a chip for it too would say it twice.
  const chips = filterChips(filter, people, currentUserId, names).filter(
    (c) => c.id !== "assignee" && !(quickDue && c.id === "due" && hasQuickDue(filter)),
  );
  const assigned = Boolean(filter.assigneeId || filter.unassigned);
  // Stitch 15 puts the chips after "+ More filters"; 13 and 14 before Assignee.
  const chipsLast = look === "calendar";

  const chipList = chips.map((chip) => (
    <span key={chip.id} className={style.chip}>
      {chip.label}
      <button
        type="button"
        aria-label={`Remove ${chip.label}`}
        onClick={() => onChange(chip.clear(filter))}
        className="rounded-full hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {look === "calendar" ? (
          <span aria-hidden className="text-[14px] leading-none">
            ×
          </span>
        ) : (
          <MaterialSymbol name={ms.close} size={15} />
        )}
      </button>
    </span>
  ));

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <SearchBox
        look={look}
        value={filter.search ?? ""}
        onChange={(search) => onChange(search ? { ...filter, search } : without(filter, "search"))}
      />

      {projects && <ProjectPill filter={filter} projects={projects} onChange={onChange} style={style} />}

      {!filter.type && !filter.subtask && <TypePill filter={filter} onChange={onChange} style={style} />}

      {!chipsLast && chipList}

      <AssigneePill
        filter={filter}
        people={people}
        currentUserId={currentUserId}
        onChange={onChange}
        active={assigned}
        style={style}
        names={names}
        onPersonPicked={onPersonPicked}
      />

      <Popover open={moreOpen} onOpenChange={onMoreOpenChange}>
        <PopoverTrigger asChild>
          <button type="button" className={style.more}>
            + More filters
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[340px] p-4">
          {moreFilters}
        </PopoverContent>
      </Popover>

      {chipsLast && chipList}

      {after}

      {quickDue && <QuickDueFilters filter={filter} onChange={onChange} pill={PILL} on={CHIP} />}

      {look !== "calendar" && <div className="flex-1" />}

      {group !== undefined && onGroup && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={PILL}>
              Group: {GROUP_TEXT[group ?? "none"]}
              <Caret size={style.caret} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {(["none", "assignee", "priority"] as const).map((value) => (
              <DropdownMenuItem
                key={value}
                onSelect={() => onGroup(value === "none" ? null : value)}
                className={cn(value === (group ?? "none") && "font-semibold")}
              >
                {GROUP_TEXT[value]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {sort && onSort && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={PILL}>
              Sort: {SORT_TEXT[sort]}
              <Caret size={style.caret} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {ISSUE_SORTS.map((value) => (
              <DropdownMenuItem
                key={value}
                onSelect={() => onSort(value)}
                className={cn(value === sort && "font-semibold")}
              >
                {SORT_LONG[value]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {end}
    </div>
  );
}

/** Typing waits a moment before it asks, so one word is one request. */
function SearchBox({
  value,
  onChange,
  look,
}: {
  value: string;
  onChange: (next: string) => void;
  look: FilterRowLook;
}) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  // A chip's × or "Clear search" changes the value from outside.
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  useEffect(() => {
    if (text.trim() === value) return;
    const timer = setTimeout(() => onChange(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text, value, onChange]);

  if (look !== "pill") {
    const { width, padding } = LOOKS[look].search;
    return (
      <label className={cn("relative flex shrink-0 items-center", width)}>
        <MaterialSymbol
          name={ms.search}
          size={17}
          className="pointer-events-none absolute left-2.5 text-muted-foreground"
        />
        <input
          type="search"
          value={text}
          maxLength={MAX_ISSUE_SEARCH_LENGTH}
          onChange={(event) => setText(event.target.value)}
          placeholder="Search issues…"
          aria-label="Search by title or key"
          className={cn(
            "h-8 w-full rounded-lg border border-border bg-surface-sunken text-[13px] text-foreground transition-colors placeholder:text-muted-foreground focus:border-brand focus:bg-surface focus:outline-none [&::-webkit-search-cancel-button]:hidden",
            padding,
            text && "pr-7",
          )}
        />
        {text && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setText("");
              onChange("");
            }}
            className="absolute right-2 flex text-muted-foreground hover:text-foreground"
          >
            <MaterialSymbol name={ms.close} size={15} />
          </button>
        )}
      </label>
    );
  }

  return (
    <label
      className={cn(
        "flex h-8 shrink-0 items-center gap-1.5 rounded-full border bg-surface px-2.5 transition-[width,box-shadow]",
        text
          ? "w-[220px] border-eagle shadow-[0_0_0_2px_color-mix(in_srgb,hsl(var(--eagle))_15%,transparent)]"
          : "w-[180px] border-border focus-within:border-eagle",
      )}
    >
      <MaterialSymbol name={ms.search} size={16} className="shrink-0 text-muted-foreground" />
      <input
        type="search"
        value={text}
        maxLength={MAX_ISSUE_SEARCH_LENGTH}
        onChange={(event) => setText(event.target.value)}
        placeholder="Search title or key…"
        aria-label="Search by title or key"
        className={cn(
          "w-full border-none bg-transparent p-0 text-[13px] text-foreground placeholder:text-muted-foreground focus:outline-none [&::-webkit-search-cancel-button]:hidden",
          text && "font-medium",
        )}
      />
      {text && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setText("");
            onChange("");
          }}
          className="flex shrink-0 text-muted-foreground hover:text-foreground"
        >
          <MaterialSymbol name={ms.close} size={16} />
        </button>
      )}
    </label>
  );
}

function Caret({ size = 16 }: { size?: number }) {
  return <MaterialSymbol name={ms.arrow_drop_down} size={size} className="text-muted-foreground" />;
}

function ProjectPill({
  filter,
  projects,
  onChange,
  style,
}: {
  filter: IssueFilter;
  projects: ProjectOption[];
  onChange: (next: IssueFilter) => void;
  style: LookStyle;
}) {
  const chosen = new Set(filter.projectIds ?? []);
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    onChange(next.size ? { ...filter, projectIds: [...next] } : without(filter, "projectIds"));
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={style.pill}>
          Project: {projectText(filter, projects)}
          <Caret size={style.caret} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
        <DropdownMenuItem onSelect={() => onChange(without(filter, "projectIds"))} className={cn(chosen.size === 0 && "font-semibold")}>
          All projects
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {projects.map((p) => (
          <DropdownMenuCheckboxItem
            key={p.id}
            checked={chosen.has(p.id)}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={() => toggle(p.id)}
            className="gap-2"
          >
            <ProjectKeyChip projectKey={p.key} />
            <span className="truncate">{p.name}</span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TypePill({
  filter,
  onChange,
  style,
}: {
  filter: IssueFilter;
  onChange: (next: IssueFilter) => void;
  style: LookStyle;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={style.pill}>
          Type
          <Caret size={style.caret} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {ISSUE_TYPES.filter((t) => t !== "SUBTASK").map((type) => (
          <DropdownMenuItem key={type} onSelect={() => onChange({ ...without(filter, "subtask"), type })} className="gap-2">
            {/* The word names the item; the icon's own label would say it twice. */}
            <span aria-hidden>
              <TypeIcon type={type} />
            </span>
            {TYPE_META[type].label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => onChange({ ...without(filter, "type"), subtask: "only" })} className="gap-2">
          <span aria-hidden>
            <TypeIcon type="SUBTASK" />
          </span>
          Subtasks only
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onChange({ ...without(filter, "type"), subtask: "exclude" })}>
          Everything but subtasks
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Every active member, a page at a time from `GET /api/people` (ADR-0101 §1).
 * Mounted only while the menu is open, so a closed pill reads nothing.
 */
function DirectoryPeople({
  query,
  currentUserId,
  onPick,
}: {
  query: string;
  currentUserId: string;
  onPick: (person: PersonOption) => void;
}) {
  const search = usePeopleSearch(query);
  const others = search.people.filter((p) => p.id !== currentUserId);
  return (
    <div className="max-h-64 overflow-y-auto">
      {others.map((person) => (
        <DropdownMenuItem
          key={person.id}
          onSelect={() => onPick({ id: person.id, name: person.name, avatarUrl: person.avatarUrl })}
          className="gap-2"
        >
          <UserAvatar name={person.name} src={person.avatarUrl} className="size-5 text-[9px]" />
          <span className="truncate">{person.name}</span>
        </DropdownMenuItem>
      ))}
      {search.status === "loading" && others.length === 0 && (
        <p className="px-2 py-1.5 text-xs text-muted-foreground">Loading people…</p>
      )}
      {search.status === "error" && (
        <button type="button" onClick={search.retry} className="px-2 py-1.5 text-xs text-accent hover:underline">
          Couldn&apos;t load people. Try again
        </button>
      )}
      {search.status === "ready" && others.length === 0 && (
        <p className="px-2 py-1.5 text-xs text-muted-foreground">Nobody by that name</p>
      )}
      {search.hasMore && search.status === "ready" && (
        <DropdownMenuItem
          onSelect={(event) => {
            // Keep the menu open: more names, not a choice.
            event.preventDefault();
            search.loadMore();
          }}
          disabled={search.loadingMore}
          className="text-xs text-accent"
        >
          {search.loadingMore ? "Loading…" : "Show more people"}
        </DropdownMenuItem>
      )}
    </div>
  );
}

function AssigneePill({
  filter,
  people,
  currentUserId,
  onChange,
  active,
  style,
  names,
  onPersonPicked,
}: {
  filter: IssueFilter;
  people: PersonOption[];
  currentUserId: string;
  onChange: (next: IssueFilter) => void;
  active: boolean;
  style: LookStyle;
  names?: FilterNamesDto;
  onPersonPicked?: (person: PersonOption) => void;
}) {
  const [query, setQuery] = useState("");
  // A list reading every active project (BR-2b) holds anyone's work, so the
  // picker offers the whole directory (FILT-20, ADR-0101) instead of BR-18's.
  const directory = filter.scope === "all";
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const others = people.filter((p) => p.id !== currentUserId);
    return (q ? others.filter((p) => p.name.toLowerCase().includes(q)) : others).slice(0, 50);
  }, [people, query, currentUserId]);
  const pick = (patch: IssueFilter) => onChange({ ...without(filter, "assigneeId", "unassigned"), ...patch });

  const trigger = active ? (
    <span className={style.chip}>
      <DropdownMenuTrigger className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
        Assignee: {assigneeText(filter, people, currentUserId, names)}
      </DropdownMenuTrigger>
      <button
        type="button"
        aria-label="Remove assignee filter"
        onClick={() => onChange(without(filter, "assigneeId", "unassigned"))}
        className="rounded-full hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <MaterialSymbol name={ms.close} size={15} />
      </button>
    </span>
  ) : (
    <DropdownMenuTrigger asChild>
      <button type="button" className={style.pill}>
        Assignee
        <Caret size={style.caret} />
      </button>
    </DropdownMenuTrigger>
  );

  return (
    <DropdownMenu onOpenChange={(open) => !open && setQuery("")}>
      {trigger}
      <DropdownMenuContent align="start" className="w-64">
        <div className="px-1 pb-1">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            // The menu's own type-ahead would steal these keys.
            onKeyDown={(event) => event.stopPropagation()}
            placeholder="Find a person"
            aria-label="Find a person"
            className="h-8 w-full rounded-md border border-border bg-surface px-2 text-[13px] focus:border-eagle focus:outline-none"
          />
        </div>
        {!query && (
          <>
            <DropdownMenuItem onSelect={() => pick({ assigneeId: currentUserId })}>Assigned to me</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => pick({ unassigned: true })}>Unassigned</DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {directory ? (
          <DirectoryPeople
            query={query}
            currentUserId={currentUserId}
            onPick={(person) => {
              onPersonPicked?.(person);
              pick({ assigneeId: person.id });
            }}
          />
        ) : (
          <div className="max-h-64 overflow-y-auto">
            {shown.map((person) => (
              <DropdownMenuItem key={person.id} onSelect={() => pick({ assigneeId: person.id })} className="gap-2">
                <UserAvatar name={person.name} src={person.avatarUrl} className="size-5 text-[9px]" />
                <span className="truncate">{person.name}</span>
              </DropdownMenuItem>
            ))}
            {shown.length === 0 && (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">Nobody by that name</p>
            )}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
