import type { CycleTimeStats, RollupCounts, WeekDelivery } from "@/features/reports/lib/delivery";

// The Delivery page (11_reports BR-10, ADR-0092): throughput, cycle time and a
// status rollup across every active project in the organization.

export interface DeliveryProjectDto {
  id: string;
  key: string;
  name: string;
}

export interface DeliveryTeamDto {
  id: string;
  name: string;
  parentTeamId: string | null;
}

export interface DeliveryProjectRowDto extends DeliveryProjectDto, RollupCounts {}

export interface DeliveryTeamRowDto extends RollupCounts {
  /** A team's id; null for the "No team" and "Unassigned" rows. */
  id: string | null;
  kind: "TEAM" | "NO_TEAM" | "UNASSIGNED";
  name: string;
  /** Nesting under parent teams, for indentation. Counts are direct members only. */
  depth: number;
}

export interface DeliveryDto {
  generatedAt: string;
  range: {
    weeks: number;
    /** First Monday and last Sunday, YYYY-MM-DD, both included. */
    from: string;
    to: string;
  };
  /** The filters applied; an unknown id is dropped and reads as null here. */
  filters: { projectId: string | null; teamId: string | null };
  /** Choices for the filters: every active project and every team. */
  projects: DeliveryProjectDto[];
  teams: DeliveryTeamDto[];
  /** Oldest first; the last is the current, partial week. */
  weeks: WeekDelivery[];
  throughput: { total: number; averagePerWeek: number | null };
  cycleTime: CycleTimeStats & { doneCount: number };
  byProject: DeliveryProjectRowDto[];
  byTeam: DeliveryTeamRowDto[];
  totals: RollupCounts;
  /**
   * How many of the projects counted here the caller's Issues workspace
   * lists (ADR-0040 membership). Below `counted`, a cross-project list holds
   * only part of the number it was opened from, and the page says so (RP-21).
   */
  listScope: { counted: number; listed: number };
}
