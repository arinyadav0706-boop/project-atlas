// Velocity arithmetic (11_reports BR-1, 12_Metrics §3, ADR-0091). Pure, so the
// sums that turn scope rows into "committed 13 · completed 3 · carried over
// 10" are tested rather than trusted.

import type { ScopeTracking, VelocitySprint } from "@/features/reports/types/report.types";

export interface VelocitySprintRow {
  id: string;
  name: string;
  completedAt: Date | null;
  scopeSnapshotAt: Date | null;
  scopeSnapshotLate: boolean;
  /** From the sprint's Done issues now: the v1 figure. */
  points: number;
  issues: number;
}

/** One `sprint_scope_issues` group: rows sharing a sprint, `committed` and `outcome`. */
export interface ScopeOutcomeGroup {
  sprintId: string;
  committed: boolean;
  outcome: "DONE" | "CARRIED_OVER" | "REMOVED" | null;
  points: number;
  issues: number;
}

export function velocitySprint(row: VelocitySprintRow, groups: ScopeOutcomeGroup[]): VelocitySprint {
  const base = { id: row.id, name: row.name, completedAt: row.completedAt?.toISOString() ?? null };
  const own = groups.filter((g) => g.sprintId === row.id);
  // Scope is known only if it was recorded at start and the close recorded
  // outcomes; otherwise the sprint keeps the v1 figure from its issues now.
  if (!row.scopeSnapshotAt || !own.some((g) => g.outcome !== null)) {
    return {
      ...base,
      points: row.points,
      issues: row.issues,
      committedPoints: null,
      committedIssues: null,
      carriedOverPoints: null,
      carriedOverIssues: null,
      addedPoints: null,
      removedPoints: null,
      scopeTracking: "NONE",
    };
  }
  const sum = (keep: (g: ScopeOutcomeGroup) => boolean) =>
    own.filter(keep).reduce((acc, g) => ({ points: acc.points + g.points, issues: acc.issues + g.issues }), {
      points: 0,
      issues: 0,
    });
  const committed = sum((g) => g.committed);
  const done = sum((g) => g.outcome === "DONE");
  const carried = sum((g) => g.outcome === "CARRIED_OVER");
  const added = sum((g) => !g.committed);
  const removed = sum((g) => g.committed && g.outcome === "REMOVED");
  const tracking: ScopeTracking = row.scopeSnapshotLate ? "LATE" : "AT_START";
  return {
    ...base,
    points: done.points,
    issues: done.issues,
    committedPoints: committed.points,
    committedIssues: committed.issues,
    carriedOverPoints: carried.points,
    carriedOverIssues: carried.issues,
    addedPoints: added.points,
    removedPoints: removed.points,
    scopeTracking: tracking,
  };
}
