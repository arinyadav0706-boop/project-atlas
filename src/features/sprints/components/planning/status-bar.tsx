import { cn } from "@/shared/lib/utils";
import type { SprintProgressDto } from "@/features/sprints/types/sprint.types";

// Stitch 08/09b's stacked bar: Done, In Review, In Progress, then To Do as the
// track. The split is the server's (07_sprint BR-7), never counted from rows.
// Stitch's track grey #DEE2E6 has no token; dark keeps the nearest line token.

const SEGMENTS = [
  { key: "DONE", label: "Done", fill: "bg-cat-green" },
  { key: "IN_REVIEW", label: "In Review", fill: "bg-cat-violet" },
  { key: "IN_PROGRESS", label: "In Progress", fill: "bg-cat-blue" },
  { key: "TODO", label: "To Do", fill: "bg-[#DEE2E6] dark:bg-border-strong" },
] as const;

export function StatusBar({
  progress,
  className,
}: {
  progress: SprintProgressDto;
  className?: string;
}) {
  const total = progress.totalIssues;
  const label = SEGMENTS.map((s) => `${s.label} ${progress.byCategory[s.key]}`).join(", ");
  return (
    <div
      role="img"
      aria-label={label}
      className={cn("flex h-2 overflow-hidden rounded-full bg-[#DEE2E6] dark:bg-border-strong", className)}
    >
      {total > 0 &&
        SEGMENTS.slice(0, 3).map((s) => {
          const count = progress.byCategory[s.key];
          if (count === 0) return null;
          return (
            <div
              key={s.key}
              title={`${s.label}: ${count}`}
              className={cn("h-full", s.fill)}
              style={{ width: `${(count / total) * 100}%` }}
            />
          );
        })}
    </div>
  );
}

/** The legend under the bar in the complete dialog (Stitch 09b). */
export function StatusLegend({ progress }: { progress: SprintProgressDto }) {
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {SEGMENTS.map((s, i) => (
        <span key={s.key} className="flex items-center gap-4">
          {i > 0 && (
            <span aria-hidden className="text-[#DEE2E6] dark:text-border-strong">
              ·
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn("size-2 rounded-full", s.fill, s.key === "TODO" && "border border-[#C1C7D0] dark:border-outline-variant")}
            />
            <span>
              {s.label}{" "}
              <strong className="font-semibold text-foreground-soft">{progress.byCategory[s.key]}</strong>
            </span>
          </span>
        </span>
      ))}
    </div>
  );
}
