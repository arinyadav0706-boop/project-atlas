import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import type { CodeLinkStateDto } from "@/features/code-integration/types/code-integration.types";
import { pipelineView, type PipelineOutcome } from "./code-link-format";

// The small marks shared by the Development panel and "View all development"
// (Stitch 10, 11, 11b). Stitch drew open and passed in #2B8A3E, which is 4.1:1
// on its own tint; they use `success-ink`, the darker green of the same hue.

const STATE_LABEL: Record<Exclude<CodeLinkStateDto, "NONE">, string> = {
  OPEN: "Open",
  MERGED: "Merged",
  CLOSED: "Closed",
};

const STATE_TONE: Record<Exclude<CodeLinkStateDto, "NONE">, string> = {
  OPEN: "bg-success-tint text-success-ink",
  // Stitch drew no merged request; violet is what merged means in git hosts.
  MERGED: "bg-cat-violet-tint text-cat-violet-ink",
  CLOSED: "bg-muted text-foreground-soft",
};

/** The merge request icon takes its state's colour (Stitch 10, 11). */
export function mergeIconTone(state: CodeLinkStateDto): string {
  if (state === "OPEN") return "text-success-ink";
  if (state === "MERGED") return "text-cat-violet-ink";
  return "text-hint";
}

export function StateChip({
  state,
  shape = "square",
  className,
}: {
  state: CodeLinkStateDto;
  /** `square` is the issue page's (11), `pill` the drawer's (10) and 11b's. */
  shape?: "square" | "pill";
  /** The drawer (10) sets it a size smaller. */
  className?: string;
}) {
  if (state === "NONE") return null;
  return (
    <span
      className={cn(
        "shrink-0 whitespace-nowrap px-2 py-0.5",
        shape === "square"
          ? "rounded text-[11px] font-medium"
          : "rounded-full text-[11px] font-semibold",
        STATE_TONE[state],
        className,
      )}
    >
      {STATE_LABEL[state]}
    </span>
  );
}

// Material Symbols, as Stitch draws them: optical size 24 on the issue page
// (11), whose font loads no opsz axis, and 20 on View all development (11b).
const PIPELINE_ICON = {
  page: { PASSED: ms.check_opsz24, FAILED: ms.close_opsz24, RUNNING: ms.sync_opsz24 },
  table: { PASSED: ms.check, FAILED: ms.close, RUNNING: ms.sync },
} as const;

function PipelineIcon({
  outcome,
  size,
  on,
}: {
  outcome: PipelineOutcome;
  size: number;
  on: keyof typeof PIPELINE_ICON;
}) {
  if (outcome === "OTHER") return null;
  return <MaterialSymbol name={PIPELINE_ICON[on][outcome]} size={size} />;
}

const INLINE_TONE: Record<PipelineOutcome, string> = {
  PASSED: "text-success-ink",
  FAILED: "text-danger-ink",
  RUNNING: "text-accent",
  OTHER: "text-hint",
};

/** Icon and word, no ground: the issue page's merge request rows (11). */
export function PipelineInline({ status }: { status: string | null }) {
  const view = pipelineView(status);
  if (!view) return null;
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[11px]",
        INLINE_TONE[view.outcome],
      )}
    >
      <PipelineIcon outcome={view.outcome} size={14} on="page" />
      {view.label}
    </span>
  );
}

const PILL_TONE: Record<PipelineOutcome, string> = {
  PASSED: "bg-success-tint text-success-ink",
  FAILED: "bg-danger-tint text-danger-ink",
  RUNNING: "bg-accent-tint text-accent",
  OTHER: "bg-muted text-foreground-soft",
};

/** The pipeline column of 11b; a dash when no event has named the link (BR-17). */
export function PipelinePill({ status }: { status: string | null }) {
  const view = pipelineView(status);
  if (!view) {
    return (
      <span className="text-muted-foreground" aria-label="No pipeline">
        —
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold",
        PILL_TONE[view.outcome],
      )}
    >
      <PipelineIcon outcome={view.outcome} size={13} on="table" />
      {view.label}
    </span>
  );
}
