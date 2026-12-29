import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { initialsOf } from "@/shared/lib/stable-colour";
import { logSwallowed } from "@/shared/lib/swallowed";
import { HomeEmpty, HomePanel } from "@/features/home/components/home-panel";
import { HomeService } from "@/features/home/services/home.service";
import { STATUS_META } from "@/features/workload/components/status-meta";
import { LIGHT_WEEKS, OVERLOADED_WEEKS } from "@/features/workload/lib/capacity";
import { unestimatedHref } from "@/features/workload/lib/workload-links";
import { workloadQuery, withWorkloadQuery } from "@/features/workload/lib/workload-query";
import type { HomeTeamLoadBandDto, HomeTeamLoadDto } from "@/features/home/types/home.types";
import type { WorkloadStatus } from "@/features/workload/types/workload.types";
import type { Actor } from "@/shared/types/actor";
import * as ms from "@/shared/components/icons/material-symbols.generated";

// Team load (02_home BR-28, ADR-0100): who on the manager's team is
// overloaded, without opening Workload. A server component with no client
// code of its own, so it adds nothing to Home's first-load JS. Labels and
// colours are Workload's (STATUS_META), so a band reads the same on both.

const ID = "home-team-load";

const BANDS: {
  key: "overloaded" | "balanced" | "hasRoom";
  status: WorkloadStatus;
  rule: string;
  empty: string;
}[] = [
  { key: "overloaded", status: "OVERLOADED", rule: `over ${OVERLOADED_WEEKS} weeks`, empty: "Nobody is over two weeks." },
  { key: "balanced", status: "BALANCED", rule: `${LIGHT_WEEKS}–${OVERLOADED_WEEKS} weeks`, empty: "Nobody is in this band." },
  // 21_workload BR-21's sentence for an empty Has room list.
  { key: "hasRoom", status: "LIGHT", rule: `under ${LIGHT_WEEKS} week`, empty: "Everyone has at least half a week queued." },
];

const LINK =
  "rounded-sm font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

/**
 * The row's content: nothing for someone the service built nothing for
 * (BR-22), the panel, or its error state. A failure here must not take the
 * rest of Home with it, so it is caught and logged rather than thrown.
 */
export async function TeamLoadSection({ actor, className }: { actor: Actor; className?: string }) {
  let data: HomeTeamLoadDto | undefined;
  try {
    data = await HomeService.teamLoad(actor);
  } catch (error) {
    logSwallowed("home.teamLoad", error);
    return (
      <div className={className}>
        <HomePanel id={ID} title="Team load" link={{ href: "/workload", label: "View workload ›" }} className="h-full">
          <HomeEmpty icon={ms.error} tone="pink" title="Team load didn't load">
            Reload the page, or open Workload for the same figures.
          </HomeEmpty>
        </HomePanel>
      </div>
    );
  }
  if (!data) return null;
  return (
    <div className={className}>
      <TeamLoadPanel data={data} />
    </div>
  );
}

export function TeamLoadPanel({ data }: { data: HomeTeamLoadDto }) {
  const team = data.team;
  const query = workloadQuery({ teamId: team?.id });
  const personHref = (userId: string) => withWorkloadQuery("/workload/people", query, { person: userId });
  const peopleHref = withWorkloadQuery("/workload/people", query);

  return (
    <HomePanel
      id={ID}
      title="Team load"
      note={team ? `${team.name} · ${data.people} ${data.people === 1 ? "person" : "people"}` : undefined}
      link={{ href: withWorkloadQuery("/workload", query), label: "View workload ›" }}
      hide="teamLoad"
      wide
      className="h-full"
      footer={
        team && data.people > 0 ? (
          <>
            <span className="truncate">
              {data.teamCount > 1 && `Largest of ${data.teamCount} teams · `}Bands on a {data.workingWeek}
            </span>
            {data.unestimated > 0 && (
              <Link href={unestimatedHref({ teamId: team.id, projectId: null, sprintId: null })} className={cn(LINK, "shrink-0")}>
                {data.unestimated} of {data.openIssues} open {data.openIssues === 1 ? "issue has" : "issues have"} no
                estimate →
              </Link>
            )}
          </>
        ) : undefined
      }
    >
      {!team ? (
        <HomeEmpty icon={ms.groups} tone="blue" title="No teams yet">
          Once your organization has teams, the largest one&apos;s load shows here.
        </HomeEmpty>
      ) : data.people === 0 ? (
        <HomeEmpty icon={ms.groups} tone="blue" title={`No one in ${team.name} yet`}>
          People added to this team show here with their load.
        </HomeEmpty>
      ) : (
        <div className="my-3 grid min-h-0 flex-1 grid-cols-1 gap-4 sm:grid-cols-3">
          {BANDS.map((b) => (
            <Band
              key={b.key}
              id={`${ID}-${b.key}`}
              status={b.status}
              rule={b.rule}
              empty={b.empty}
              band={data[b.key]}
              idle={b.key === "hasRoom" ? data.idle : 0}
              personHref={personHref}
              peopleHref={peopleHref}
            />
          ))}
        </div>
      )}
    </HomePanel>
  );
}

function Band({
  id,
  status,
  rule,
  empty,
  band,
  idle,
  personHref,
  peopleHref,
}: {
  id: string;
  status: WorkloadStatus;
  rule: string;
  empty: string;
  band: HomeTeamLoadBandDto;
  idle: number;
  personHref: (userId: string) => string;
  peopleHref: string;
}) {
  const meta = STATUS_META[status];
  const more = band.count - band.people.length;
  return (
    <div role="group" aria-labelledby={id} className="flex min-h-0 flex-col rounded-[10px] border border-border-subtle px-3 py-2.5">
      <h3 id={id} className="flex items-baseline gap-1.5">
        <span aria-hidden className={cn("size-2 shrink-0 self-center rounded-full", meta.dot)} />
        <span className="text-[18px] font-bold leading-none tabular-nums text-foreground">{band.count}</span>
        <span className="text-[12.5px] font-semibold text-foreground-soft">{meta.label}</span>
        <span className="truncate text-[11.5px] text-muted-foreground">
          <span aria-hidden>· </span>
          {rule}
          {idle > 0 && `, ${idle} with no open work`}
        </span>
      </h3>
      {band.count === 0 ? (
        <p className="mt-2 text-[12.5px] text-muted-foreground">{empty}</p>
      ) : (
        <ul aria-labelledby={id} className="mt-2 flex min-h-0 flex-col gap-1 overflow-y-auto">
          {band.people.map((p) => (
            <li key={p.userId}>
              <Link
                href={personHref(p.userId)}
                className="-mx-1 flex items-center justify-between gap-2 rounded-md px-1 py-0.5 transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
                      STATUS_META[p.status].avatar,
                    )}
                  >
                    {initialsOf(p.name)}
                  </span>
                  <span className="truncate text-[12.5px] font-medium text-foreground">{p.name}</span>
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                    STATUS_META[p.status].chip,
                  )}
                >
                  {p.openIssues === 0 ? "no open work" : `${p.weeksOfWork} wk`}
                </span>
              </Link>
            </li>
          ))}
          {more > 0 && (
            <li>
              <Link href={peopleHref} className={cn(LINK, "text-[12px]")}>
                +{more} more<span className="sr-only"> {meta.label}</span>
              </Link>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
