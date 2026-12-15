import type { ProjectDirectoryItemDto } from "@/features/projects/types/project-directory.types";
import { initialsOf, stableColour } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";

// The small pictures of a project's numbers, shared by its card and its row,
// with the classes of Stitch screen 05. What each number means:
// docs/12_Metrics/01_Metric_Definitions.md §8.

type Item = ProjectDirectoryItemDto;
type Person = Item["members"][number];

export const openIssues = ({ issues }: Pick<Item, "issues">) =>
  issues.todo + issues.inProgress + issues.inReview;

/**
 * Initials on the person's colour, or their photo. Stitch drew bright grounds;
 * these are the darker ones white text can be read on (UI-48). Stitch's sizes:
 * `size-6 text-[10px]` on cards and the lead column, `size-5 text-[9px]` in a row.
 */
export function PersonDot({ person, className }: { person: Person; className: string }) {
  return (
    <span
      title={person.name}
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-full font-medium text-white",
        stableColour(person.name),
        className,
      )}
    >
      {person.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- avatars come from the sign-in provider, any host
        <img src={person.avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        initialsOf(person.name)
      )}
    </span>
  );
}

/** Stitch draws three parts: in review counts as in progress (03_projects.md, UI). */
export function issueParts({ issues }: Pick<Item, "issues">) {
  return {
    todo: issues.todo,
    inProgress: issues.inProgress + issues.inReview,
    done: issues.done,
  };
}

export function issueSummary({ issues }: Pick<Item, "issues">): string {
  return [
    `${issues.todo.toLocaleString()} to do`,
    `${issues.inProgress.toLocaleString()} in progress`,
    `${issues.inReview.toLocaleString()} in review`,
    `${issues.done.toLocaleString()} done`,
  ].join(", ");
}

const SEGMENTS = [
  { part: "todo", label: "To do", colour: "bg-neutral" },
  { part: "inProgress", label: "In progress", colour: "bg-brand" },
  { part: "done", label: "Done", colour: "bg-success" },
] as const;

export function IssueBar({ project }: { project: Pick<Item, "issues"> }) {
  const parts = issueParts(project);
  const total = parts.todo + parts.inProgress + parts.done;
  return (
    <div
      role="img"
      aria-label={`Issues: ${issueSummary(project)}`}
      className={cn(
        "flex h-1.5 w-full overflow-hidden rounded-full",
        total === 0 ? "bg-muted" : "bg-neutral",
      )}
    >
      {total > 0 &&
        SEGMENTS.map(({ part, label, colour }) => (
          <div
            key={part}
            className={colour}
            style={{ width: `${(parts[part] / total) * 100}%` }}
            title={label}
          />
        ))}
    </div>
  );
}

export function sprintSummary(sprint: NonNullable<Item["activeSprint"]>): string {
  return `${sprint.name}: ${sprint.doneIssues.toLocaleString()} of ${sprint.totalIssues.toLocaleString()} issues done`;
}

/** The percentage is always written beside it, so the bar itself is silent. */
export function SprintBar({
  percent,
  className,
}: {
  percent: number;
  className: string;
}) {
  return (
    <div aria-hidden className={cn("overflow-hidden rounded-full bg-muted", className)}>
      <div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
    </div>
  );
}
