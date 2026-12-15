"use client";

import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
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
import { initialsOf, stableTinted } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import {
  CHIP,
  ISSUE_TYPES,
  PILL,
  PRIORITIES,
  PRIORITY_META,
  SORT_LABEL,
  TYPE_META,
  TypeIcon,
  statusPillClass,
} from "./issue-list-parts";
import { MAX_ISSUE_SEARCH_LENGTH, type IssueFilter } from "@/features/issues/types/issue-filter.types";
import { PROJECT_ISSUE_SORTS } from "@/features/issues/types/issue-sort.types";
import type { IssueListQuery } from "@/features/issues/lib/issue-list-url";
import type { WorkflowStatusDto } from "@/features/workflow/types/workflow.types";

// Stitch 06's filter row. The four common facets are always-visible pills;
// every value in force shows as its own blue chip with a ×, as 06c draws it;
// the rarer facets live under "+ Filter". Group and Sort sit flush right.

export interface FilterOptions {
  statuses: WorkflowStatusDto[];
  members: { userId: string; name: string; avatarUrl: string | null }[];
  labels: { id: string; name: string }[];
  components: { id: string; name: string }[];
  epics: { id: string; key: string; title: string }[];
  sprints: { id: string; name: string; status: string }[];
}

const DUE_LABEL = { OVERDUE: "Overdue", THIS_WEEK: "Due this week", NONE: "No due date" } as const;

const MENU_LIST = "max-h-72 overflow-y-auto";

export function IssueFilterRow({
  query,
  options,
  search,
  onSearch,
  onChange,
  onClear,
}: {
  query: IssueListQuery;
  options: FilterOptions;
  search: string;
  onSearch: (text: string) => void;
  onChange: (next: IssueListQuery) => void;
  onClear: () => void;
}) {
  const { filter } = query;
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
  const epic = options.epics.find((e) => e.id === filter.epicId);
  const sprint = options.sprints.find((s) => s.id === filter.sprintId);
  const openSprints = options.sprints.filter((s) => s.status !== "COMPLETED");
  const narrowed =
    Boolean(search.trim()) ||
    Object.keys(filter).some((k) => k !== "projectIds") ||
    Boolean(query.statusId);

  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-4 md:px-8">
      <div className="flex min-w-48 flex-1 basis-0 flex-wrap items-center gap-2 text-xs">
        <label className="flex h-8 w-48 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface px-3 text-muted-foreground focus-within:border-eagle hover:border-outline-variant">
          <MaterialSymbol name="search:opsz=24" size={16} />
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

        <Facet label="Status">
          {options.statuses.map((s) => (
            <DropdownMenuItem key={s.id} onSelect={() => onChange({ ...query, statusId: s.id })}>
              <span className={cn("rounded-[6px] px-2 py-0.5 text-xs font-medium", statusPillClass(s.color))}>
                {s.name}
              </span>
            </DropdownMenuItem>
          ))}
        </Facet>

        <Facet
          label="Assignee"
          tight
          extra={
            <span className="flex items-center -space-x-1" aria-hidden>
              {options.members.slice(0, 4).map((m) => (
                <Face key={m.userId} name={m.name} className="size-4 text-[8px] font-bold ring-1 ring-surface" />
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
            {options.labels.find((l) => l.id === id)?.name ?? "Label"}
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
        {filter.due && (
          <Chip label="Due" onRemove={() => setFilter({ due: undefined })}>
            {DUE_LABEL[filter.due]}
          </Chip>
        )}
        {(filter.dueFrom || filter.dueTo) && !filter.due && (
          <Chip label="Due dates" onRemove={() => setFilter({ dueFrom: undefined, dueTo: undefined })}>
            Due {filter.dueFrom ?? "…"} – {filter.dueTo ?? "…"}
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
              className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-outline-variant bg-surface px-2.5 text-muted-foreground transition-colors hover:border-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <MaterialSymbol name="add:opsz=24" size={16} />
              Filter
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            {options.labels.length > 0 && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Labels</DropdownMenuSubTrigger>
                <DropdownMenuSubContent className={MENU_LIST}>
                  {options.labels.map((l) => (
                    <DropdownMenuCheckboxItem
                      key={l.id}
                      checked={(filter.labelIds ?? []).includes(l.id)}
                      onSelect={(event) => event.preventDefault()}
                      onCheckedChange={() => toggleIn("labelIds", l.id)}
                    >
                      {l.name}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            {options.epics.length > 0 && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Epic</DropdownMenuSubTrigger>
                <DropdownMenuSubContent className={cn(MENU_LIST, "max-w-72")}>
                  {options.epics.map((e) => (
                    <DropdownMenuItem key={e.id} onSelect={() => setFilter({ epicId: e.id })} className="gap-2">
                      <span className="font-mono text-xs text-muted-foreground">{e.key}</span>
                      <span className="truncate">{e.title}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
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
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setFilter({ type: undefined, subtask: "exclude" })}>
              Hide subtasks
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {narrowed && (
          <button
            type="button"
            onClick={onClear}
            className="shrink-0 whitespace-nowrap rounded px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs text-foreground-soft">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={cn(PILL, "px-2.5")}>
              <span className="text-muted-foreground">Group:</span>
              <span className="font-medium">{query.group === "status" ? "Status" : "None"}</span>
              <Caret />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onChange({ ...query, group: "status" })}>Status</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onChange({ ...query, group: "none" })}>None</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={cn(PILL, "px-2.5")}>
              <span className="text-muted-foreground">Sort:</span>
              <span className="font-medium">{SORT_LABEL[query.sort].short}</span>
              <Caret />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {PROJECT_ISSUE_SORTS.map((sort) => (
              <DropdownMenuItem
                key={sort}
                onSelect={() => onChange({ ...query, sort })}
                className={cn(sort === query.sort && "font-semibold")}
              >
                {SORT_LABEL[sort].long}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

const CATEGORY = { TODO: "To do", IN_PROGRESS: "In progress", IN_REVIEW: "In review", DONE: "Done" } as const;

/** "Rohit Mehta" → "Rohit M.", as 06c writes a person on a chip. */
function shortName(name: string): string {
  const words = name.trim().split(/\s+/);
  return words.length > 1 ? `${words[0]} ${words[words.length - 1]![0]}.` : name;
}

function Caret() {
  return (
    <span className="text-muted-foreground">
      <MaterialSymbol name="arrow_drop_down:opsz=24" size={16} />
    </span>
  );
}

function Face({ name, className }: { name: string; className: string }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-mono",
        stableTinted(name),
        className,
      )}
    >
      {initialsOf(name)}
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
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn(PILL, tight && "gap-1.5 px-2.5")}>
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
  return (
    <span className={CHIP}>
      {children}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label}`}
        className="ml-0.5 rounded-full hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <MaterialSymbol name="close:opsz=24" size={14} />
      </button>
    </span>
  );
}
