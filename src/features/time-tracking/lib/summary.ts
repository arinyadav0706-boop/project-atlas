import type { TimeSummaryDto } from "@/features/time-tracking/types/time-tracking.types";

// What the Time tracking cards (Stitch 10c, 11) draw from a summary. Pure, so
// the percentages are tested once and both cards say the same thing.
export interface SummaryView {
  // No estimate, or an estimate of 0: there is nothing to take a share of.
  hasEstimate: boolean;
  over: boolean;
  // Share of the estimate used, rounded; may exceed 100 when over.
  usedPercent: number;
  // 0–100, for the bar's width.
  barPercent: number;
  // What is left, as a share of the estimate; never negative.
  leftPercent: number;
}

export function summaryView(summary: TimeSummaryDto): SummaryView {
  const { estimateMinutes, loggedMinutes } = summary;
  const over = estimateMinutes !== null && loggedMinutes > estimateMinutes;
  if (estimateMinutes === null || estimateMinutes <= 0) {
    return {
      hasEstimate: false,
      over,
      usedPercent: 0,
      barPercent: over ? 100 : 0,
      leftPercent: 0,
    };
  }
  const exact = (loggedMinutes / estimateMinutes) * 100;
  // Rounding must not erase the edges (I-5): 995 of 1,000 minutes is not
  // "100% used · 0% left" while five minutes remain, and one minute logged is
  // not "0% used". Strictly between the ends stays strictly between 1 and 99.
  const usedPercent =
    exact > 0 && exact < 100 ? Math.min(99, Math.max(1, Math.round(exact))) : Math.round(exact);
  const barPercent = Math.min(100, usedPercent);
  return {
    hasEstimate: true,
    over,
    usedPercent,
    barPercent,
    leftPercent: 100 - barPercent,
  };
}
