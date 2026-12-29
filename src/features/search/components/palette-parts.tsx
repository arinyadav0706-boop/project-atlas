"use client";

import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { cn } from "@/shared/lib/utils";
import { stableTint } from "@/shared/lib/stable-colour";
import {
  PRIORITY_META,
  TypeIcon,
  statusPillClass,
} from "@/features/issues/components/issue-list-parts";
import type {
  SearchIssueResult,
  SearchPersonResult,
  SearchProjectResult,
} from "@/features/search/types/search.types";

// The pieces of Stitch 03's palette (ADR-0077): rows, the preview pane and the
// key chips. Stitch's #2F7EDA words are 4.1:1 on white; #2373CF is the nearest
// shade of that hue at 4.5:1 (UI-48), as on the Inbox.

export const KEY_TEXT = "text-[#1F63B8] dark:text-primary-ink";

/** A key hint: Stitch 03's footer and input chips. */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "rounded border border-[#E3E5E9] bg-surface px-[5px] py-px font-sans text-[11px] font-medium text-[#2E3440] dark:border-border dark:text-foreground-soft",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/** The query's words in #FFF3BF, as Stitch marks "login". */
export function Highlight({ text, query }: { text: string; query: string }) {
  const terms = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0);
  if (terms.length === 0) return <>{text}</>;
  const pattern = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  const parts = text.split(pattern);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark
            key={i}
            className="rounded-[3px] bg-[#FFF3BF] px-0.5 font-semibold text-[#0B0D12] dark:bg-[color-mix(in_srgb,#FAB005_30%,transparent)] dark:text-foreground"
          >
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

export function StatusPill({ issue, size = "row" }: { issue: SearchIssueResult; size?: "row" | "preview" }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap font-semibold",
        size === "row" ? "h-5 rounded-[5px] px-[7px] text-[11px]" : "h-[22px] rounded-md px-2 text-[11px]",
        statusPillClass(issue.statusColor),
      )}
    >
      {issue.statusName}
    </span>
  );
}

function EnterChip() {
  return (
    <span
      aria-hidden
      className="rounded border border-[#B5D4F8] bg-surface px-1 text-[11px] font-semibold text-[#1F63B8] shadow-[0_1px_2px_rgba(31,99,184,0.08)] dark:border-accent-line dark:text-primary-ink"
    >
      ↵
    </span>
  );
}

const ROW =
  "flex w-full cursor-pointer items-center justify-between rounded-lg px-3 text-left";
const ROW_ACTIVE = "bg-[#EAF3FD] dark:bg-accent-tint";

export function IssueRow({
  issue,
  query,
  active,
}: {
  issue: SearchIssueResult;
  query: string;
  active: boolean;
}) {
  return (
    <div className={cn(ROW, "h-9", active && ROW_ACTIVE)}>
      <div className="flex min-w-0 items-center gap-2.5">
        <TypeIcon type={issue.type} size={16} />
        <span className={cn("shrink-0 font-mono text-[12px]", KEY_TEXT, active ? "font-semibold" : "font-medium")}>
          {issue.key}
        </span>
        <span className={cn("truncate text-[13px] text-foreground", active && "font-medium")}>
          <Highlight text={issue.title} query={query} />
        </span>
      </div>
      <div className="ml-2 flex shrink-0 items-center gap-2">
        <StatusPill issue={issue} />
        {active && <EnterChip />}
      </div>
    </div>
  );
}

export function projectLetters(key: string): string {
  return key.slice(0, 2).toUpperCase() || "?";
}

export function ProjectTile({ project, size = 22 }: { project: { key: string }; size?: 22 | 32 }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center font-bold",
        size === 22 ? "size-[22px] rounded-md text-[11px]" : "size-8 rounded-lg text-[12px]",
        stableTint(project.key),
      )}
    >
      {projectLetters(project.key)}
    </span>
  );
}

export function ProjectRow({
  project,
  query,
  active,
}: {
  project: SearchProjectResult;
  query: string;
  active: boolean;
}) {
  return (
    <div className={cn(ROW, "h-[34px]", active && ROW_ACTIVE)}>
      <div className="flex min-w-0 items-center gap-2.5">
        <ProjectTile project={project} />
        <span className="truncate text-[13px] font-medium text-foreground">
          <Highlight text={project.name} query={query} />
        </span>
        {project.starred && (
          <span className="flex items-center text-[13px] text-[#F5B400]">
            <span aria-hidden>★</span>
            <span className="sr-only">Starred</span>
          </span>
        )}
      </div>
      <div className="ml-2 flex shrink-0 items-center gap-2">
        <span className="text-[11px] text-muted-foreground">{project.openIssues} open</span>
        {active && <EnterChip />}
      </div>
    </div>
  );
}

export function PersonRow({
  person,
  query,
  active,
}: {
  person: SearchPersonResult;
  query: string;
  active: boolean;
}) {
  return (
    <div className={cn(ROW, "h-[34px]", active && ROW_ACTIVE)}>
      <div className="flex min-w-0 items-center gap-2.5">
        <UserAvatar name={person.name} src={person.avatarUrl} className="size-[22px] text-[10px] font-semibold" />
        <span className="truncate text-[13px] text-foreground">
          <strong className="font-semibold">
            <Highlight text={person.name} query={query} />
          </strong>{" "}
          <span className="text-muted-foreground">· {person.email}</span>
        </span>
      </div>
      {active && <EnterChip />}
    </div>
  );
}

export interface PaletteAction {
  id: string;
  label: string;
  icon: MaterialSymbolName;
  /** Stitch 03's tinted tile for this action. */
  tile: string;
  /** A real shortcut only; the app has no G-sequences (UI-70). */
  shortcut?: string;
  /** Where ↵ goes, when it is a page. */
  href?: string;
  run?: () => void;
}

export function ActionRow({ action, active }: { action: PaletteAction; active: boolean }) {
  return (
    <div className={cn(ROW, "h-[34px]", active && ROW_ACTIVE)}>
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden className={cn("flex size-[22px] shrink-0 items-center justify-center rounded-md", action.tile)}>
          <MaterialSymbol name={action.icon} size={15} />
        </span>
        <span className="truncate text-[13px] font-medium text-foreground">{action.label}</span>
      </div>
      <div className="ml-2 flex shrink-0 items-center gap-1">
        {action.shortcut && (
          <span className="rounded border border-[#E8EAED] bg-[#F5F6F8] px-[5px] text-[10px] font-medium text-muted-foreground dark:border-border dark:bg-surface-sunken">
            {action.shortcut}
          </span>
        )}
        {active && <EnterChip />}
      </div>
    </div>
  );
}

// --- The preview pane (360px) ---

const DUE = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-[12px] text-muted-foreground">{label}</span>
      <div className="min-w-0 text-[13px] font-medium text-foreground">{children}</div>
    </div>
  );
}

function OpenButtons({ onOpen, onOpenNewTab }: { onOpen: () => void; onOpenNewTab?: () => void }) {
  return (
    <div className="mt-4 flex flex-col gap-2">
      <button
        type="button"
        tabIndex={-1}
        onClick={onOpen}
        className="flex h-9 w-full items-center justify-center gap-2 rounded-full bg-[linear-gradient(135deg,#2F7EDA,#1F63B8)] text-[13px] font-semibold text-white shadow-[0_2px_6px_rgba(31,99,184,0.2)]"
      >
        <span>Open</span>
        <span aria-hidden className="rounded bg-white/[0.22] px-[5px] py-px font-mono text-[11px]">
          ↵
        </span>
      </button>
      {onOpenNewTab && (
        <button
          type="button"
          tabIndex={-1}
          onClick={onOpenNewTab}
          className="flex h-9 w-full items-center justify-center gap-2 rounded-full border border-[#D2D6DB] bg-surface text-[13px] font-medium text-[#2E3440] hover:bg-surface-sunken dark:border-border dark:text-foreground-soft"
        >
          <span>Open in new tab</span>
          <span
            aria-hidden
            className="rounded border border-[#E3E5E9] bg-[#F1F3F5] px-[5px] py-px font-mono text-[11px] text-muted-foreground dark:border-border dark:bg-surface-sunken"
          >
            ⌘↵
          </span>
        </button>
      )}
    </div>
  );
}

export function IssuePreview({
  issue,
  onOpen,
  onOpenNewTab,
}: {
  issue: SearchIssueResult;
  onOpen: () => void;
  onOpenNewTab: () => void;
}) {
  const priority = PRIORITY_META[issue.priority];
  return (
    <div className="flex h-full flex-col justify-between">
      <div className="flex flex-col gap-3.5">
        <div className="flex items-center gap-2">
          <span className={cn("font-mono text-[13px] font-semibold", KEY_TEXT)}>{issue.key}</span>
          <span className="truncate rounded-md bg-[#EAF3FD] px-2 py-0.5 text-[11px] font-medium text-[#1F63B8] dark:bg-accent-tint dark:text-primary-ink">
            {issue.projectName}
          </span>
        </div>
        <h2 className="text-[18px] font-semibold leading-6 tracking-[-0.015em] text-foreground">{issue.title}</h2>
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-[#EEF0F3] bg-[#F9FAFB] p-3.5 dark:border-border dark:bg-surface-sunken">
          <Field label="Status">
            <StatusPill issue={issue} size="preview" />
          </Field>
          <Field label="Assignee">
            {issue.assignee ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <UserAvatar
                  name={issue.assignee.name}
                  src={issue.assignee.avatarUrl}
                  className="size-5 text-[10px] font-semibold"
                />
                <span className="truncate">{issue.assignee.name}</span>
              </span>
            ) : (
              <span className="font-normal text-muted-foreground">Unassigned</span>
            )}
          </Field>
          <Field label="Priority">
            <span className={cn("flex items-center gap-1", priority.tone)}>
              <MaterialSymbol name={ms.flag} size={16} />
              <span>{priority.label}</span>
            </span>
          </Field>
          <Field label="Sprint">
            {issue.sprintName ?? <span className="font-normal text-muted-foreground">None</span>}
          </Field>
          <Field label="Due">
            {issue.dueDate ? DUE.format(new Date(`${issue.dueDate}T00:00:00Z`)) : <span className="font-normal text-muted-foreground">None</span>}
          </Field>
          <Field label="Points">
            <span className="font-semibold">{issue.storyPoints ?? <span className="font-normal text-muted-foreground">—</span>}</span>
          </Field>
        </div>
        {issue.descriptionExcerpt && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-muted-foreground">Description</span>
            <p className="line-clamp-2 text-[13px] leading-[19px] text-[#2E3440] dark:text-foreground-soft">
              {issue.descriptionExcerpt}
            </p>
          </div>
        )}
      </div>
      <OpenButtons onOpen={onOpen} onOpenNewTab={onOpenNewTab} />
    </div>
  );
}

/** Stitch draws only the issue preview; other rows get the same frame, smaller. */
export function SimplePreview({
  icon,
  title,
  lines,
  onOpen,
  onOpenNewTab,
}: {
  icon: React.ReactNode;
  title: string;
  lines: string[];
  onOpen: () => void;
  onOpenNewTab?: () => void;
}) {
  return (
    <div className="flex h-full flex-col justify-between">
      <div className="flex flex-col gap-3.5">
        <div className="flex items-center gap-3">
          {icon}
          <h2 className="min-w-0 truncate text-[18px] font-semibold leading-6 tracking-[-0.015em] text-foreground">
            {title}
          </h2>
        </div>
        {lines.length > 0 && (
          <div className="flex flex-col gap-1 rounded-xl border border-[#EEF0F3] bg-[#F9FAFB] p-3.5 text-[13px] text-[#2E3440] dark:border-border dark:bg-surface-sunken dark:text-foreground-soft">
            {lines.map((line) => (
              <span key={line} className="truncate">
                {line}
              </span>
            ))}
          </div>
        )}
      </div>
      <OpenButtons onOpen={onOpen} onOpenNewTab={onOpenNewTab} />
    </div>
  );
}
