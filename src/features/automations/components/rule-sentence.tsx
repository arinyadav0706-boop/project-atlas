import { cn } from "@/shared/lib/utils";
import type { PillTone } from "@/shared/components/settings/settings-parts";
import type { SentencePart } from "@/features/automations/lib/engine";
import type { AutomationRunOutcomeDto } from "@/features/automations/types/automation.types";

/** The shipped outcome words (31_automations §6): Ran, Skipped, Failed. */
export const OUTCOME: Record<AutomationRunOutcomeDto, { label: string; tone: PillTone }> = {
  SUCCESS: { label: "Ran", tone: "green" },
  SKIPPED: { label: "Skipped", tone: "grey" },
  FAILED: { label: "Failed", tone: "coral" },
};

// Stitch 23's When / If / Then pills. #2F7EDA and #7950F2 are under 4.5:1 on
// their tints at 11px, so the words take the nearest passing shade (#1C6EC9,
// #764CEE); Then's #16794B already passes.
const PILL: Record<NonNullable<SentencePart["pill"]>, string> = {
  When: "bg-[#EAF3FD] text-[#1C6EC9] dark:bg-accent-tint dark:text-primary-ink",
  If: "bg-[#F1EDFB] text-[#764CEE] dark:bg-cat-violet-tint dark:text-cat-violet-ink",
  Then: "bg-[#E7F5EE] text-[#16794B] dark:bg-success-tint dark:text-success-ink",
};

export function SentencePill({ word }: { word: NonNullable<SentencePart["pill"]> }) {
  return (
    <span className={cn("rounded-full px-[7px] py-px text-[11px] font-semibold", PILL[word])}>
      {word}
    </span>
  );
}

/** A rule as one wrapping line, each clause kept whole with its pill. */
export function RuleSentence({ parts, className }: { parts: SentencePart[]; className?: string }) {
  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-1 text-[13px] text-[#2E3440] dark:text-foreground-soft",
        className,
      )}
    >
      {parts.map((part, i) =>
        part.pill ? (
          <span key={i} className="inline-flex items-center gap-1 whitespace-nowrap">
            <SentencePill word={part.pill} />
            <span>{part.text}</span>
          </span>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </p>
  );
}
