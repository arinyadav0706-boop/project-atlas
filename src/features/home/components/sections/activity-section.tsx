import Link from "next/link";
import { HomeService } from "@/features/home/services/home.service";
import { HomeEmpty, HomePanel } from "@/features/home/components/home-panel";
import { PanelTabs } from "@/features/home/components/panel-tabs";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { AdminCapability, hasCapability } from "@/features/admin/authz/capabilities";
import type { Actor } from "@/shared/types/actor";
import type { ActivityItemDto, HomeActivityTab } from "@/features/home/types/home.types";

const TABS: { tab: HomeActivityTab; label: string }[] = [
  { tab: "all", label: "All" },
  { tab: "comments", label: "Comments" },
  { tab: "status", label: "Status changes" },
  { tab: "assignments", label: "Assignments" },
];

// Recent activity (BR-14): what other people did to my work in the last two
// weeks, every row a recorded event. "View audit log" only for people who can
// open it (the page enforces that itself; this only avoids a dead link).
export async function ActivitySection({
  actor,
  projectIds,
  tab,
  hrefFor,
}: {
  actor: Actor;
  projectIds: string[];
  tab: HomeActivityTab;
  hrefFor: (tab: HomeActivityTab) => string;
}) {
  const { items } = await HomeService.activity(actor, projectIds, tab);
  return (
    <HomePanel
      id="home-activity"
      title="Recent activity"
      link={hasCapability(actor, AdminCapability.VIEW_AUDIT_LOG) ? { href: "/admin/audit-log", label: "View audit log" } : undefined}
      wide
      className="h-full !py-[18px]"
      tabs={
        <PanelTabs
          label="Activity views"
          size="sm"
          tabs={TABS.map((t) => ({ href: hrefFor(t.tab), label: t.label, active: t.tab === tab }))}
        />
      }
    >
      {items.length === 0 ? (
        <HomeEmpty icon="history" tone="violet" title="Nothing new">
          Comments, status changes and reassignments on your issues from the last two weeks show up here.
        </HomeEmpty>
      ) : (
        <ul className="-mx-1.5 my-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          {items.map((item) => (
            <li key={item.id}>
              <Row item={item} />
            </li>
          ))}
        </ul>
      )}
    </HomePanel>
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
