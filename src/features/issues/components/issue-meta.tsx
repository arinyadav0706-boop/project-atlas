import {
  Zap,
  Bookmark,
  SquareCheck,
  Bug,
  Equal,
  ChevronsUp,
  CornerDownRight,
  ChevronUp,
  ChevronDown,
  ChevronsDown,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/lib/utils";
import type {
  IssuePriorityDto,
  IssueStatusDto,
  IssueTypeDto,
} from "@/features/issues/types/issue.types";

// How an issue's type, priority and status look, everywhere (DESIGN.md).
// Colour always comes with a shape and a label.

const TYPE: Record<IssueTypeDto, { icon: LucideIcon; color: string; label: string }> = {
  EPIC: { icon: Zap, color: "text-type-epic", label: "Epic" },
  STORY: { icon: Bookmark, color: "text-type-story", label: "Story" },
  TASK: { icon: SquareCheck, color: "text-type-task", label: "Task" },
  BUG: { icon: Bug, color: "text-type-bug", label: "Bug" },
  SUBTASK: { icon: CornerDownRight, color: "text-type-subtask", label: "Subtask" },
};

const PRIORITY: Record<IssuePriorityDto, { icon: LucideIcon; color: string; label: string }> = {
  HIGHEST: { icon: ChevronsUp, color: "text-destructive", label: "Highest" },
  HIGH: { icon: ChevronUp, color: "text-cat-orange", label: "High" },
  MEDIUM: { icon: Equal, color: "text-cat-blue", label: "Medium" },
  LOW: { icon: ChevronDown, color: "text-muted-foreground", label: "Low" },
  LOWEST: { icon: ChevronsDown, color: "text-muted-foreground", label: "Lowest" },
};

const STATUS: Record<
  IssueStatusDto,
  { dot: string; pill: "default" | "accent" | "purple" | "success"; label: string }
> = {
  TODO: { dot: "bg-neutral", pill: "default", label: "To Do" },
  IN_PROGRESS: { dot: "bg-brand", pill: "accent", label: "In Progress" },
  IN_REVIEW: { dot: "bg-cat-violet", pill: "purple", label: "In Review" },
  DONE: { dot: "bg-success", pill: "success", label: "Done" },
};

export const typeLabel = (t: IssueTypeDto) => TYPE[t].label;
export const priorityLabel = (p: IssuePriorityDto) => PRIORITY[p].label;
export const statusLabel = (s: IssueStatusDto) => STATUS[s].label;

export function IssueTypeIcon({ type, className }: { type: IssueTypeDto; className?: string }) {
  const { icon: Icon, color, label } = TYPE[type];
  return <Icon className={cn("size-4", color, className)} role="img" aria-label={label} />;
}

export function PriorityIcon({
  priority,
  className,
}: {
  priority: IssuePriorityDto;
  className?: string;
}) {
  const { icon: Icon, color, label } = PRIORITY[priority];
  return (
    <Icon
      className={cn("size-4", color, className)}
      role="img"
      aria-label={`${label} priority`}
    />
  );
}

/**
 * The status as a pill. Projects name their own statuses (30_workflow BR-1), so
 * pass `name` where it is known; the colour always comes from the category.
 */
export function StatusPill({
  status,
  name,
  className,
}: {
  status: IssueStatusDto;
  name?: string;
  className?: string;
}) {
  return (
    <Badge variant={STATUS[status].pill} className={className}>
      <span className="truncate">{name ?? STATUS[status].label}</span>
    </Badge>
  );
}

/** Icon and word. The word stays ink: five coloured words a row is noise. */
export function PriorityLabel({
  priority,
  className,
}: {
  priority: IssuePriorityDto;
  className?: string;
}) {
  const { icon: Icon, color, label } = PRIORITY[priority];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap text-meta font-medium text-foreground-soft",
        className,
      )}
    >
      <Icon className={cn("size-4 shrink-0", color)} aria-hidden />
      {label}
    </span>
  );
}

export function StatusDot({ status, className }: { status: IssueStatusDto; className?: string }) {
  return <span className={cn("h-2 w-2 rounded-full", STATUS[status].dot, className)} />;
}
