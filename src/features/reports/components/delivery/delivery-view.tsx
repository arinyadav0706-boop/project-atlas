"use client";

import { useMemo, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import { PillMenu } from "@/shared/components/ui/pill-menu";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { formatPerWeek } from "@/shared/components/charts";
import {
  DEFAULT_DELIVERY_RANGE,
  DELIVERY_RANGES,
  deliveryIssuesHref,
  type DeliveryLinkScope,
  type DeliveryRange,
} from "@/features/reports/lib/delivery";
import type { DeliveryDto } from "@/features/reports/types/delivery.types";
import { PANEL } from "@/features/reports/components/report-parts";
import { CycleTrendCard, ThroughputCard, WeeksTable } from "./delivery-charts";
import { RollupCard } from "./delivery-rollup";

// The Delivery page (11_reports BR-10, ADR-0092): how the whole organization
// is delivering, for everyone. The server renders from the URL; a filter
// change is a navigation, so a filtered view is a link.

const ALL = "__all";

const RANGES = DELIVERY_RANGES.map((weeks) => ({ value: String(weeks) as `${DeliveryRange}`, label: `${weeks} weeks` }));

function pageHref(filters: { weeks: number; projectId: string | null; teamId: string | null }): string {
  const q = new URLSearchParams();
  if (filters.weeks !== DEFAULT_DELIVERY_RANGE) q.set("weeks", String(filters.weeks));
  if (filters.projectId) q.set("projectId", filters.projectId);
  if (filters.teamId) q.set("teamId", filters.teamId);
  const text = q.toString();
  return text ? `/reports/delivery?${text}` : "/reports/delivery";
}

function Kpi({
  icon,
  tile,
  label,
  value,
  href,
  children,
}: {
  icon: MaterialSymbolName;
  tile: string;
  label: string;
  value: string | null;
  href: string | null;
  children: ReactNode;
}) {
  const number = (
    <span className="mb-1 mt-[3px] text-[28px] font-semibold leading-[1.15] text-foreground tabular-nums">{value ?? "—"}</span>
  );
  return (
    <div className={cn(PANEL, "flex min-h-[112px] items-center gap-3.5 px-4 py-3.5")}>
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", tile)}>
        <MaterialSymbol name={icon} size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <span className="truncate text-xs font-medium leading-[1.2] text-muted-foreground">{label}</span>
        {href && value !== null ? (
          <Link href={href} className="w-fit rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
            {number}
          </Link>
        ) : (
          number
        )}
        <span className="truncate text-[11px] text-muted-foreground tabular-nums">{children}</span>
      </div>
    </div>
  );
}

export function DeliveryView({ data }: { data: DeliveryDto }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const scope: DeliveryLinkScope = useMemo(() => ({ ...data.filters }), [data.filters]);
  const go = (next: Partial<{ weeks: number; projectId: string | null; teamId: string | null }>) =>
    startTransition(() => router.push(pageHref({ weeks: data.range.weeks, ...data.filters, ...next })));

  const projectOptions = [
    { value: ALL, label: `All active projects · ${data.projects.length}` },
    ...data.projects.map((p) => ({ value: p.id, label: `${p.key} · ${p.name}` })),
  ];
  const teamOptions = [{ value: ALL, label: "All teams" }, ...data.teams.map((t) => ({ value: t.id, label: t.name }))];
  const rangeLink = { kind: "completed" as const, from: data.range.from, to: data.range.to };
  const { throughput, cycleTime, totals, listScope } = data;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-cat-blue-tint text-cat-blue">
            <MaterialSymbol name="bar_chart" size={22} />
          </span>
          <div>
            <h1 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.01em] text-foreground">Delivery</h1>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              Throughput, cycle time and open work across every active project.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {pending && <span className="text-xs text-muted-foreground">Loading…</span>}
          <PillMenu
            label="Project"
            value={data.filters.projectId ?? ALL}
            options={projectOptions}
            onChange={(v) => go({ projectId: v === ALL ? null : v })}
          />
          <PillMenu
            label="Team"
            value={data.filters.teamId ?? ALL}
            options={teamOptions}
            onChange={(v) => go({ teamId: v === ALL ? null : v })}
          />
          <SegmentedControl
            label="Time range"
            value={String(data.range.weeks) as `${DeliveryRange}`}
            options={RANGES}
            onChange={(v) => go({ weeks: Number(v) })}
            look="pill"
          />
        </div>
      </div>

      {listScope.listed < listScope.counted && (
        // ADR-0092 §4: the numbers count every active project; the Issues
        // workspace lists the ones you belong to (ADR-0040), so a list opened
        // across projects can hold fewer issues than its number (RP-21).
        <p role="note" className="rounded-card border border-border bg-muted/50 px-4 py-2.5 text-[12px] text-foreground-soft">
          These figures count all {listScope.counted} active projects. A number opens the Issues list, which shows the{" "}
          {listScope.listed} {listScope.listed === 1 ? "project" : "projects"} you belong to, so it can list fewer. Pick a
          project, or use the By project rows, to open its exact list.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Kpi
          icon="task_alt:fill=1,opsz=24"
          tile="bg-cat-green-tint text-cat-green"
          label={`Finished · last ${data.range.weeks} weeks`}
          value={throughput.total.toLocaleString("en-US")}
          href={deliveryIssuesHref(scope, rangeLink)}
        >
          {throughput.averagePerWeek === null
            ? "no whole week in the range yet"
            : `avg ${formatPerWeek(throughput.averagePerWeek)} over whole weeks`}
        </Kpi>
        <Kpi
          icon="timelapse:fill=1,opsz=24"
          tile="bg-cat-orange-tint text-cat-orange"
          label="Cycle time · median"
          value={cycleTime.medianDays === null ? null : `${cycleTime.medianDays} ${cycleTime.medianDays === 1 ? "day" : "days"}`}
          href={deliveryIssuesHref(scope, rangeLink)}
        >
          {cycleTime.medianDays === null
            ? cycleTime.doneCount > 0
              ? `none of ${cycleTime.doneCount} finished issues went through In Progress`
              : "nothing finished in the range"
            : `85% within ${cycleTime.p85Days} d · mean ${cycleTime.meanDays} d · ${cycleTime.sampleSize} measured`}
        </Kpi>
        <Kpi
          icon="speed:fill=1,opsz=24"
          tile="bg-cat-violet-tint text-cat-violet"
          label="Open now"
          value={totals.open.toLocaleString("en-US")}
          href={deliveryIssuesHref(scope, { kind: "open" })}
        >
          {totals.IN_PROGRESS.toLocaleString("en-US")} in progress · {totals.IN_REVIEW.toLocaleString("en-US")} in review ·{" "}
          {totals.TODO.toLocaleString("en-US")} to do
        </Kpi>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ThroughputCard data={data} scope={scope} className="xl:min-h-[380px]" />
        <CycleTrendCard data={data} scope={scope} className="xl:min-h-[380px]" />
      </div>
      <WeeksTable data={data} scope={scope} />
      <RollupCard data={data} scope={scope} />
    </div>
  );
}
