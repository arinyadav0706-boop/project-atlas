import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";

// "☑ 3/7" for a checklist (41_checklists BR-12), beside the subtask chip on
// cards and list rows. Its own icon, `checklist`, so the two counts are never
// read as one.

export function ChecklistProgressChip({
  done,
  total,
  className,
}: {
  done: number;
  total: number;
  className?: string;
}) {
  return (
    <span
      title={`Checklist: ${done} of ${total} done`}
      className={cn("flex shrink-0 items-center gap-0.5 text-[11px] tabular-nums", className)}
    >
      <MaterialSymbol name={ms.checklist} size={13} />
      <span className="sr-only">Checklist </span>
      {done}/{total}
    </span>
  );
}
