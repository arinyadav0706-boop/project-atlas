import Link from "next/link";
import { HomeService } from "@/features/home/services/home.service";
import { HomeEmpty } from "@/features/home/components/home-panel";
import { HomeTabs } from "@/features/home/components/home-tabs";
import { homeIssuesHref } from "@/features/home/lib/home-links";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { StatusPill, priorityLabel } from "@/features/issues/components/issue-meta";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";
import type { IssueListItemDto, IssuePriorityDto } from "@/features/issues/types/issue.types";
import type { Actor } from "@/shared/types/actor";
import type { HomeWorkTab } from "@/features/home/types/home.types";
import { MyDayService } from "@/features/my-day/services/my-day.service";
import { AddToMyDayRowButton } from "@/features/my-day/components/add-to-my-day-button";

const TABS: { tab: HomeWorkTab; label: string }[] = [
  { tab: "assigned", label: "Assigned to me" },
  { tab: "reported", label: "Reported by me" },
  { tab: "mentioned", label: "Mentioned" },
];

const EMPTY: Record<HomeWorkTab, { title: string; body: string }> = {
  assigned: { title: "Nothing assigned to you", body: "Work assigned to you will show up here." },
  reported: { title: "Nothing open that you reported", body: "Open issues you created will show up here." },
  mentioned: { title: "No open mentions", body: "Open issues where someone @mentions you will show up here." },
};

// Stitch 02 draws priority as a filled flag in its own colours: red for High,
// orange for Medium, cyan for Low. The label beside it carries the meaning.
const FLAG: Record<IssuePriorityDto, string> = {
  HIGHEST: "text-danger-ink",
  HIGH: "text-danger-ink",
  MEDIUM: "text-cat-orange",
  LOW: "text-cat-cyan",
  LOWEST: "text-cat-cyan",
};

// Row 3 of Stitch 02 (BR-1, BR-13). All three tabs load with the page and
// switch in the browser. The panel has a fixed height and the list scrolls
// inside it under a sticky header.
export async function MyWorkSection({
  actor,
  projectIds,
  tab,
}: {
  actor: Actor;
  projectIds: string[];
  tab: HomeWorkTab;
}) {
  const [lists, inMyDay] = await Promise.all([
    HomeService.workTabs(actor, projectIds),
    MyDayService.todayIssueIds(actor).then((ids) => new Set(ids)),
  ]);
  const me = actor.userId;
  // BR-9: each tab's "View all" lands on the same question, in the same order.
  const viewAll: Record<HomeWorkTab, string> = {
    assigned: homeIssuesHref(actor, projectIds, { assigneeId: me, openOnly: "true", sort: "DUE_DATE_ASC" }),
    reported: homeIssuesHref(actor, projectIds, { reporterId: me, openOnly: "true", sort: "DUE_DATE_ASC" }),
    mentioned: homeIssuesHref(actor, projectIds, { mentionedUserId: me, openOnly: "true" }),
  };

  return (
    <HomeTabs
      id="home-my-work"
      title="My work"
      param="work"
      label="My work views"
      initial={tab}
      wide
      className="h-full !py-[18px]"
      tabs={TABS.map((t) => {
        const list = lists[t.tab];
        return {
          id: t.tab,
          label: t.label,
          count: list.total.toLocaleString("en-US"),
          note: `${list.total.toLocaleString("en-US")} open · ${list.dueThisWeek} due this week`,
          link: list.total > 0 ? { href: viewAll[t.tab], label: "View all" } : undefined,
          content: <WorkList tab={t.tab} items={list.items} inMyDay={inMyDay} />,
        };
      })}
    />
  );
}

// Issue, Project, Status, Priority, Due, and the assignee on the other tabs.
const COLUMNS = {
  mine: "grid-cols-[minmax(0,1fr)_minmax(0,9rem)_8.5rem_6rem_4.5rem]",
  others: "grid-cols-[minmax(0,1fr)_minmax(0,9rem)_8.5rem_6rem_4.5rem_2rem]",
} as const;

function WorkList({ tab, items, inMyDay }: { tab: HomeWorkTab; items: IssueListItemDto[]; inMyDay: Set<string> }) {
  if (items.length === 0) {
    return (
      <HomeEmpty icon={ms.task_alt} tone="blue" title={EMPTY[tab].title}>
        {EMPTY[tab].body}
      </HomeEmpty>
    );
  }
  const showAssignee = tab !== "assigned";
  const columns = showAssignee ? COLUMNS.others : COLUMNS.mine;
  return (
    <div className="my-1 min-h-0 flex-1 overflow-auto">
      <div className="min-w-[560px] text-[13px]">
        <div
          aria-hidden
          className="sticky top-0 z-10 flex h-8 items-center bg-surface-sunken text-[11.5px] font-medium uppercase tracking-[0.03em] text-muted-foreground"
        >
          <div className={cn("grid flex-1 items-center", columns)}>
            <span className="px-3">Issue</span>
            <span className="px-3">Project</span>
            <span className="px-3">Status</span>
            <span className="px-3">Priority</span>
            <span className="px-3 text-right">Due</span>
            {showAssignee && <span />}
          </div>
          {/* The "Add to My Day" column (40_my_day UI). */}
          <span className="w-8 shrink-0" />
        </div>
        {/* Each row is one link (H-1). A link stretched over a table row with
            ::after needs the <tr> to be its containing block, which not every
            engine honours; there the overlay covered the whole panel, tabs
            included, and every click opened the same issue. */}
        <ul className="divide-y divide-border-subtle">
          {items.map((item) => (
            <li key={item.id} className="group flex items-center">
              <Row item={item} columns={columns} showAssignee={showAssignee} />
              <span className="flex w-8 shrink-0 justify-center">
                <AddToMyDayRowButton issueId={item.id} issueKey={item.key} planned={inMyDay.has(item.id)} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Row({ item, columns, showAssignee }: { item: IssueListItemDto; columns: string; showAssignee: boolean }) {
  return (
    <Link
      href={`/projects/${item.projectId}/issues/${item.id}`}
      className={cn(
        "grid h-11 min-w-0 flex-1 items-center transition-colors hover:bg-surface-sunken",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
        columns,
      )}
    >
      <span className="flex min-w-0 items-center gap-2 px-3">
        <span className="shrink-0 font-mono text-[12px] font-semibold text-accent">{item.key}</span>
        <span className="truncate font-medium text-foreground">{item.title}</span>
      </span>
      <span className="truncate whitespace-nowrap px-3 text-[12.5px] text-muted-foreground">{item.projectName ?? "—"}</span>
      <span className="px-3">
        <StatusPill status={item.status} name={item.workflowStatus?.name} className="h-[22px] rounded-badge px-2 text-[11px] font-semibold" />
      </span>
      <span className="px-3">
        <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] font-medium text-foreground-soft">
          <MaterialSymbol name={ms.flag_fill1} size={14} className={FLAG[item.priority]} />
          {priorityLabel(item.priority)}
        </span>
      </span>
      <span
        className={cn(
          "whitespace-nowrap px-3 text-right text-[12px] tabular-nums",
          // Overdue is decided by the service against one request clock.
          item.dueOverdue ? "font-semibold text-danger-ink" : "text-muted-foreground",
        )}
      >
        {item.dueDate ? formatDue(item.dueDate) : "—"}
        {item.dueOverdue && <span className="sr-only"> (overdue)</span>}
      </span>
      {showAssignee && (
        <span className="px-1.5">
          {item.assignee ? (
            <UserAvatar name={item.assignee.name} src={item.assignee.avatarUrl} className="size-[22px]" title={item.assignee.name} alt={item.assignee.name} />
          ) : (
            <span className="sr-only">Unassigned</span>
          )}
        </span>
      )}
    </Link>
  );
}

// A due date is a day: label it in UTC, the calendar the rest of the app uses.
function formatDue(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
