"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import {
  OPEN_STATUSES,
  deliveryIssuesHref,
  type DeliveryLinkScope,
  type DeliveryRowScope,
  type RollupCounts,
  type TeamKey,
} from "@/features/reports/lib/delivery";
import type { DeliveryDto, DeliveryTeamRowDto } from "@/features/reports/types/delivery.types";
import { ReportPanel } from "@/features/reports/components/report-parts";

// The status rollup (11_reports BR-10): open work by status now, and what was
// finished in the range, per project or per the assignee's team. Each count
// opens the list it counts; the two views sum to the same totals.

type View = "project" | "team";

const VIEWS: { value: View; label: string }[] = [
  { value: "project", label: "By project" },
  { value: "team", label: "By team" },
];

const STATUS_LABEL = { TODO: "To do", IN_PROGRESS: "In progress", IN_REVIEW: "In review" } as const;

const TH = "px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground";
const TD = "px-3 py-2 text-right tabular-nums";

function Count({ value, href, strong }: { value: number; href: string | null; strong?: boolean }) {
  if (value === 0) return <span className="text-muted-foreground">0</span>;
  const text = value.toLocaleString("en-US");
  if (!href) return <span className={strong ? "font-semibold" : undefined}>{text}</span>;
  return (
    <Link
      href={href}
      className={cn(
        "rounded text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        strong ? "font-semibold" : "font-medium",
      )}
    >
      {text}
    </Link>
  );
}

function Cells({
  counts,
  scope,
  row,
  range,
  strong,
}: {
  counts: RollupCounts;
  scope: DeliveryLinkScope;
  row: DeliveryRowScope;
  range: { from: string; to: string };
  strong?: boolean;
}) {
  return (
    <>
      {OPEN_STATUSES.map((status) => (
        <td key={status} className={TD}>
          <Count value={counts[status]} href={deliveryIssuesHref(scope, { kind: "status", status }, row)} strong={strong} />
        </td>
      ))}
      <td className={cn(TD, "bg-muted/40")}>
        <Count value={counts.open} href={deliveryIssuesHref(scope, { kind: "open" }, row)} strong />
      </td>
      <td className={TD}>
        <Count value={counts.done} href={deliveryIssuesHref(scope, { kind: "completed", ...range }, row)} strong={strong} />
      </td>
    </>
  );
}

function teamKey(row: DeliveryTeamRowDto): TeamKey {
  if (row.kind === "TEAM") return { kind: "TEAM", teamId: row.id! };
  return { kind: row.kind };
}

export function RollupCard({ data, scope, className }: { data: DeliveryDto; scope: DeliveryLinkScope; className?: string }) {
  const [view, setView] = useState<View>("project");
  const range = { from: data.range.from, to: data.range.to };
  const rows = view === "project" ? data.byProject : data.byTeam;
  return (
    <ReportPanel
      id="delivery-rollup"
      title="Status rollup"
      className={className}
      actions={<SegmentedControl label="Group by" value={view} options={VIEWS} onChange={setView} look="pill" />}
      footer={
        <p className="mt-2 text-[11px] text-muted-foreground">
          {view === "project"
            ? "Open issues now, by status · Done = finished in the range · active projects with any work"
            : "By the assignee's team · a sub-team sits under its parent and counts its own members only · No team has no list to open yet"}
        </p>
      }
    >
      {rows.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">No open or recently finished work in this scope.</p>
      ) : (
        <div className="mt-2 max-h-[520px] overflow-auto">
          <table className="w-full min-w-[620px] text-[13px]">
            <caption className="sr-only">
              Open issues by status and issues finished in the range, {view === "project" ? "per project" : "per team"}
            </caption>
            <thead className="sticky top-0 z-10 border-b border-border bg-surface">
              <tr>
                <th scope="col" className={cn(TH, "text-left")}>{view === "project" ? "Project" : "Team"}</th>
                {OPEN_STATUSES.map((s) => (
                  <th key={s} scope="col" className={TH}>{STATUS_LABEL[s]}</th>
                ))}
                <th scope="col" className={cn(TH, "bg-muted/40")}>Open</th>
                <th scope="col" className={TH}>Done</th>
              </tr>
            </thead>
            <tbody>
              {view === "project"
                ? data.byProject.map((p) => (
                    <tr key={p.id} className="border-b border-border">
                      <th scope="row" className="max-w-[280px] px-3 py-2 text-left font-medium text-foreground">
                        <Link href={`/projects/${p.id}/reports`} className="flex min-w-0 items-center gap-2 hover:underline">
                          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-foreground-soft">{p.key}</span>
                          <span className="truncate">{p.name}</span>
                        </Link>
                      </th>
                      <Cells counts={p} scope={scope} row={{ projectId: p.id }} range={range} />
                    </tr>
                  ))
                : data.byTeam.map((t) => (
                    <tr key={t.id ?? t.kind} className="border-b border-border">
                      <th scope="row" className="px-3 py-2 text-left font-medium text-foreground">
                        <span className={cn("block truncate", t.kind !== "TEAM" && "italic text-foreground-soft")} style={{ paddingLeft: t.depth * 16 }}>
                          {t.depth > 0 && <span aria-hidden className="mr-1 text-muted-foreground">└</span>}
                          {t.name}
                        </span>
                      </th>
                      <Cells counts={t} scope={scope} row={{ team: teamKey(t) }} range={range} />
                    </tr>
                  ))}
            </tbody>
            <tfoot className="sticky bottom-0 border-t border-border bg-surface">
              <tr>
                <th scope="row" className="px-3 py-2 text-left font-semibold text-foreground">Total</th>
                <Cells counts={data.totals} scope={scope} row={{}} range={range} strong />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </ReportPanel>
  );
}
