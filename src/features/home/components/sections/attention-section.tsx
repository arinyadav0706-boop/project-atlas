import Link from "next/link";
import { cn } from "@/shared/lib/utils";
import { HomeService } from "@/features/home/services/home.service";
import { CountPill, HomeEmpty, HomePanel, IconTile, type TileTone } from "@/features/home/components/home-panel";
import type { MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import type { AttentionItemDto, AttentionKind } from "@/features/home/types/home.types";
import type { Actor } from "@/shared/types/actor";

// The attention inbox (ADR-0012, BR-2, BR-21), Stitch 02's right of My work.
// Every registered source renders the same way; the tile says why the item is
// here before the words do. No "Dismiss all" (UI-31).
const KIND: Record<AttentionKind, { icon: MaterialSymbolName; tone: TileTone; why: string }> = {
  BLOCKED: { icon: ms.warning, tone: "pink", why: "Blocked" },
  OVERDUE: { icon: ms.alarm, tone: "orange", why: "Overdue" },
  MENTION: { icon: ms.alternate_email, tone: "cyan", why: "Mentioned" },
  UPDATED: { icon: ms.swap_horiz, tone: "blue", why: "Changed" },
  ASSIGNED: { icon: ms.person_add, tone: "blue", why: "Assigned" },
  REVIEW_REQUEST: { icon: ms.rate_review, tone: "violet", why: "Review requested" },
  APPROVAL: { icon: ms.task_alt, tone: "green", why: "Approval" },
};

export async function AttentionSection({ actor, projectIds }: { actor: Actor; projectIds: string[] }) {
  const { items, truncated } = await HomeService.attention(actor, projectIds);
  return (
    <HomePanel
      id="home-attention"
      hide="attention"
      title="Needs your attention"
      count={items.length > 0 ? <CountPill tone="danger">{`${items.length}${truncated ? "+" : ""}`}</CountPill> : undefined}
      className="h-full"
      footer={
        items.length > 0 ? (
          <>
            <span />
            {/* BR-2: every item is drawn above; mentions, assignments and
                comments live in full in the Inbox. Not "View all": overdue and
                blocked items are not notifications (H-8). */}
            <Link
              href="/notifications"
              className="rounded-sm text-[12.5px] font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Open Inbox
            </Link>
          </>
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <HomeEmpty icon={ms.inbox} tone="green" title="You're all caught up!">
          Blockers, overdue work, mentions and changes to your issues show up here.
        </HomeEmpty>
      ) : (
        // Every item the pill counts is drawn (H-7); the panel scrolls inside.
        <ul className="-mx-1 my-auto flex min-h-0 flex-col gap-2.5 overflow-y-auto px-1 py-0.5">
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

function Row({ item }: { item: AttentionItemDto }) {
  const kind = KIND[item.kind];
  return (
    <Link
      href={item.href}
      className="flex items-center justify-between gap-2 rounded-lg p-1.5 transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
    >
      <span className="flex min-w-0 items-center gap-3">
        <IconTile icon={kind.icon} tone={kind.tone} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[13.5px] font-semibold text-foreground">
            <span className="sr-only">{kind.why}: </span>
            {item.title}
          </span>
          {item.detail && <span className="truncate text-[12px] text-muted-foreground">{item.detail}</span>}
        </span>
      </span>
      <span
        className={cn(
          "ml-2 shrink-0 text-[11.5px] font-medium tabular-nums",
          item.kind === "OVERDUE" ? "text-danger-ink" : "text-muted-foreground",
        )}
      >
        <time dateTime={item.occurredAt}>{item.occurredAgo}</time>
      </span>
    </Link>
  );
}
