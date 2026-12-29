import Link from "next/link";
import { HomeService } from "@/features/home/services/home.service";
import { HomeEmpty } from "@/features/home/components/home-panel";
import { HomeTabs } from "@/features/home/components/home-tabs";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { AdminCapability, hasCapability } from "@/features/admin/authz/capabilities";
import type { Actor } from "@/shared/types/actor";
import type { ActivityItemDto, HomeActivityTab } from "@/features/home/types/home.types";
import * as ms from "@/shared/components/icons/material-symbols.generated";

const TABS: { tab: HomeActivityTab; label: string }[] = [
  { tab: "all", label: "All" },
  { tab: "comments", label: "Comments" },
  { tab: "status", label: "Status changes" },
  { tab: "assignments", label: "Assignments" },
];

// Recent activity (BR-14): what other people did to my work in the last two
// weeks, every row a recorded event. All four tabs load with the page and
// switch in the browser. "View audit log" only for people who can open it
// (the page enforces that itself; this only avoids a dead link).
export async function ActivitySection({
  actor,
  projectIds,
  tab,
}: {
  actor: Actor;
  projectIds: string[];
  tab: HomeActivityTab;
}) {
  const lists = await HomeService.activityTabs(actor, projectIds);
  return (
    <HomeTabs
      id="home-activity"
      title="Recent activity"
      param="activity"
      label="Activity views"
      size="sm"
      initial={tab}
      link={hasCapability(actor, AdminCapability.VIEW_AUDIT_LOG) ? { href: "/admin/audit-log", label: "View audit log" } : undefined}
      wide
      className="h-full !py-[18px]"
      tabs={TABS.map((t) => ({ id: t.tab, label: t.label, content: <ActivityList tab={t.tab} items={lists[t.tab].items} /> }))}
    />
  );
}

const EMPTY: Record<HomeActivityTab, string> = {
  all: "Comments, status changes and reassignments on your issues from the last two weeks show up here.",
  comments: "Comments other people left on your issues in the last two weeks show up here.",
  status: "Status changes other people made to your issues in the last two weeks show up here.",
  assignments: "Reassignments of your issues in the last two weeks show up here.",
};

function ActivityList({ tab, items }: { tab: HomeActivityTab; items: ActivityItemDto[] }) {
  if (items.length === 0) {
    return (
      <HomeEmpty icon={ms.history} tone="violet" title="Nothing new">
        {EMPTY[tab]}
      </HomeEmpty>
    );
  }
  return (
    <ul className="-mx-1.5 my-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
      {items.map((item) => (
        <li key={item.id}>
          <Row item={item} />
        </li>
      ))}
    </ul>
  );
}

function Row({ item }: { item: ActivityItemDto }) {
  const who = item.actor?.name ?? (item.kind === "COMMENT" ? "An automation" : "Someone");
  return (
    <Link
      href={item.href}
      className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <UserAvatar name={who} src={item.actor?.avatarUrl} className="size-7 shrink-0 text-[10px]" />
        <span className="truncate text-[13px] text-foreground-soft">
          <span className="font-semibold text-foreground">{who}</span> <Sentence item={item} />
        </span>
      </span>
      <time dateTime={item.occurredAt} className="ml-2 shrink-0 text-[11.5px] text-muted-foreground tabular-nums">
        {item.occurredAgo}
      </time>
    </Link>
  );
}

function Key({ item }: { item: ActivityItemDto }) {
  return <span className="font-mono text-[12px] font-semibold text-accent">{item.issue.key}</span>;
}

function Sentence({ item }: { item: ActivityItemDto }) {
  switch (item.kind) {
    case "COMMENT":
      return (
        <>
          commented on <Key item={item} />
          {item.excerpt && <span className="text-muted-foreground"> · {item.excerpt}</span>}
        </>
      );
    case "STATUS":
      return (
        <>
          moved <Key item={item} /> to{" "}
          <span className="font-medium text-foreground">{item.status}</span>
        </>
      );
    case "ASSIGNMENT":
      if (item.toMe) {
        return (
          <>
            assigned <Key item={item} /> to <span className="font-semibold text-foreground">You</span>
          </>
        );
      }
      return item.assignee ? (
        <>
          assigned <Key item={item} /> to <span className="font-semibold text-foreground">{item.assignee.name}</span>
        </>
      ) : (
        <>
          unassigned <Key item={item} />
        </>
      );
  }
}
