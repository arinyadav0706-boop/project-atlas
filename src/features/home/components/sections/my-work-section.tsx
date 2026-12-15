import Link from "next/link";
import { HomeService } from "@/features/home/services/home.service";
import { HomeEmpty, HomePanel } from "@/features/home/components/home-panel";
import { PanelTabs } from "@/features/home/components/panel-tabs";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { StatusPill, priorityLabel } from "@/features/issues/components/issue-meta";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { cn } from "@/shared/lib/utils";
import { addDays, startOfWeek, toDayString } from "@/shared/lib/day";
import type { IssueListItemDto, IssuePriorityDto } from "@/features/issues/types/issue.types";
import type { Actor } from "@/shared/types/actor";
import type { HomeWorkTab } from "@/features/home/types/home.types";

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

// Stitch 02 draws priority as a filled flag. The colours are the app's
// priority colours (issue-meta), not the screen's sample ones.
const FLAG: Record<IssuePriorityDto, string> = {
  HIGHEST: "text-destructive",
  HIGH: "text-cat-orange",
  MEDIUM: "text-cat-blue",
  LOW: "text-muted-foreground",
  LOWEST: "text-muted-foreground",
};

// Row 3 of Stitch 02 (BR-1, BR-13). The panel has a fixed height and the
// table scrolls inside it under a sticky header.
export async function MyWorkSection({
  actor,
  projectIds,
  tab,
  hrefFor,
}: {
  actor: Actor;
  projectIds: string[];
  tab: HomeWorkTab;
  /** The Home URL with this panel's tab switched, every other tab kept. */
  hrefFor: (tab: HomeWorkTab) => string;
}) {
  const { items, truncated } = await HomeService.workTab(actor, projectIds, tab);
  const sunday = toDayString(addDays(startOfWeek(new Date()), 6));
  const dueThisWeek = items.filter((i) => i.dueDate && toDayString(new Date(i.dueDate)) <= sunday).length;
  const showAssignee = tab !== "assigned";

  return (
    <HomePanel
      id="home-my-work"
      title="My work"
      note={`${items.length}${truncated ? "+" : ""} open · ${dueThisWeek} due this week`}
      wide
      className="h-full !py-[18px]"
      // Only "Assigned to me" has a list page that answers the same question:
      // the issue filter has no reporter or mention facet (BR-9, BR-13).
      link={
        tab === "assigned"
          ? { href: `/issues?assigneeId=${encodeURIComponent(actor.userId)}&openOnly=true`, label: "View all" }
          : undefined
      }
      tabs={
        <PanelTabs
          label="My work views"
          tabs={TABS.map((t) => ({
            href: hrefFor(t.tab),
            label: t.label,
            active: t.tab === tab,
            // "10+" when the list is capped: a floor must not read as the total.
            count: `${items.length}${truncated ? "+" : ""}`,
          }))}
        />
      }
    >
      {items.length === 0 ? (
        <HomeEmpty icon="task_alt" tone="blue" title={EMPTY[tab].title}>
          {EMPTY[tab].body}
        </HomeEmpty>
      ) : (
        <div className="-mx-1 my-1 min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
            <thead className="sticky top-0 z-10 bg-surface-sunken">
              <tr className="h-8 text-[11.5px] uppercase tracking-[0.03em] text-muted-foreground">
                <th scope="col" className="px-3 font-medium">Issue</th>
                <th scope="col" className="px-3 font-medium">Project</th>
                <th scope="col" className="px-3 font-medium">Status</th>
                <th scope="col" className="px-3 font-medium">Priority</th>
                <th scope="col" className="px-3 text-right font-medium">Due</th>
                {showAssignee && (
                  <th scope="col" className="w-8 px-2">
                    <span className="sr-only">Assignee</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {items.map((item) => (
                <Row key={item.id} item={item} showAssignee={showAssignee} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </HomePanel>
  );
}

function Row({ item, showAssignee }: { item: IssueListItemDto; showAssignee: boolean }) {
  const href = `/projects/${item.projectId}/issues/${item.id}`;
  return (
    <tr className="group relative h-11 transition-colors hover:bg-surface-sunken">
      <td className="max-w-0 px-3 sm:w-[46%]">
        <span className="flex min-w-0 items-center gap-2">
          {/* The key is the row's link; its ::after covers the whole row. */}
          <Link
            href={href}
            className="shrink-0 font-mono text-[12px] font-semibold text-accent after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-focus"
          >
            {item.key}
          </Link>
          <span className="truncate font-medium text-foreground">{item.title}</span>
        </span>
      </td>
      <td className="max-w-0 truncate px-3 text-[12.5px] text-muted-foreground" title={item.projectName ?? undefined}>
        {item.projectName ?? "—"}
      </td>
      <td className="px-3">
        <StatusPill status={item.status} name={item.workflowStatus?.name} className="h-[22px] rounded-badge px-2 text-[11px] font-semibold" />
      </td>
      <td className="px-3">
        <span className="inline-flex items-center gap-1 whitespace-nowrap text-[12px] font-medium text-foreground-soft">
          <MaterialSymbol name="flag:fill=1" size={14} className={FLAG[item.priority]} />
          {priorityLabel(item.priority)}
        </span>
      </td>
      <td
        className={cn(
          "whitespace-nowrap px-3 text-right text-[12px] tabular-nums",
          // Overdue is decided by the service against one request clock.
          item.dueOverdue ? "font-semibold text-danger-ink" : "text-muted-foreground",
        )}
      >
        {item.dueDate ? formatDue(item.dueDate) : "—"}
        {item.dueOverdue && <span className="sr-only"> (overdue)</span>}
      </td>
      {showAssignee && (
        <td className="px-2">
          {item.assignee ? (
            <UserAvatar name={item.assignee.name} src={item.assignee.avatarUrl} className="size-[22px]" title={item.assignee.name} alt={item.assignee.name} />
          ) : (
            <span className="sr-only">Unassigned</span>
          )}
        </td>
      )}
    </tr>
  );
}

// A due date is a day: label it in UTC, the calendar the rest of the app uses.
function formatDue(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
