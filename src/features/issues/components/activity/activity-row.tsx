import Link from "next/link";
import {
  ArrowLeftRight,
  CirclePlus,
  Clock,
  MessageSquare,
  Paperclip,
  Pencil,
  Timer,
  Trash2,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { cn } from "@/shared/lib/utils";
import { statusPillClass } from "@/features/issues/components/issue-list-parts";
import type { IssueActivityDto } from "@/features/issues/types/issue-activity.types";
import {
  activityTime,
  describeActivity,
  type ActivityIcon,
  type ActivitySegment,
} from "./activity-text";

// One event of Stitch 10d. Stitch's #2B8A3E (created) has no token within
// reach, so it takes success-ink, a shade darker; its #8C919D struck-through
// file name was 3.2:1 and takes muted-foreground.

const RAIL: Record<ActivityIcon, { Icon: LucideIcon; tone: string }> = {
  status: { Icon: ArrowLeftRight, tone: "bg-accent-tint text-accent" },
  comment: { Icon: MessageSquare, tone: "bg-muted text-muted-foreground" },
  time: { Icon: Clock, tone: "bg-muted text-muted-foreground" },
  estimate: { Icon: Timer, tone: "bg-muted text-muted-foreground" },
  file: { Icon: Paperclip, tone: "bg-muted text-muted-foreground" },
  edit: { Icon: Pencil, tone: "bg-muted text-muted-foreground" },
  delete: { Icon: Trash2, tone: "bg-danger-tint text-danger-ink" },
  created: { Icon: CirclePlus, tone: "bg-success-tint text-success-ink" },
  automation: { Icon: Zap, tone: "bg-cat-violet-tint text-cat-violet-ink" },
};

function Segment({
  segment,
  statusColour,
}: {
  segment: ActivitySegment;
  statusColour: (name: string) => string;
}) {
  switch (segment.kind) {
    case "text":
      return <span className="text-muted-foreground">{segment.text}</span>;
    case "strong":
      return <span className="font-semibold text-foreground">{segment.text}</span>;
    case "status":
      return (
        <span
          className={cn(
            "inline-block rounded-full px-2 py-0.5 align-middle text-micro font-medium",
            statusPillClass(statusColour(segment.text)),
          )}
        >
          {segment.text}
        </span>
      );
    case "arrow":
      return (
        <>
          <span aria-hidden className="text-micro text-control-off">
            →
          </span>
          <span className="sr-only">to</span>
        </>
      );
    case "file":
      return segment.deleted ? (
        <span className="break-all font-mono text-micro text-muted-foreground line-through">
          {segment.text}
        </span>
      ) : (
        <span className="inline-block break-all rounded bg-muted px-1.5 py-0.5 align-middle font-mono text-micro font-medium text-foreground-soft">
          {segment.text}
        </span>
      );
  }
}

export function ActivityRow({
  item,
  issueId,
  projectId,
  now,
  statusColour,
}: {
  item: IssueActivityDto;
  issueId: string;
  projectId: string;
  now: Date;
  statusColour: (name: string) => string;
}) {
  const line = describeActivity(item, now);
  const { Icon, tone } = RAIL[line.icon];
  const { actor } = item;
  const automation = actor.kind === "AUTOMATION";

  return (
    <li className="relative flex items-start gap-3">
      <span
        aria-hidden
        className={cn(
          "absolute -left-9 top-0 flex size-7 items-center justify-center rounded-full border border-surface",
          tone,
        )}
      >
        <Icon className="size-3.5" />
      </span>
      <div className="flex w-full min-w-0 flex-col gap-1">
        <div className="flex items-start justify-between text-control">
          <p className="min-w-0 break-words leading-[22px]">
            {automation ? (
              <>
                {/* A rule, never a person (31_automations BR-3): no avatar. */}
                <span
                  aria-hidden
                  className="mr-1.5 inline-flex size-[18px] items-center justify-center rounded-full bg-cat-violet-tint align-middle text-cat-violet-ink"
                >
                  <Zap className="size-3" />
                </span>
                <span className="rounded bg-cat-violet-tint px-1.5 py-0.5 align-middle text-micro font-semibold uppercase tracking-wider text-cat-violet-ink">
                  Automation
                </span>
              </>
            ) : (
              <>
                {actor.kind === "USER" && (
                  <UserAvatar
                    name={actor.name}
                    src={actor.avatarUrl}
                    className="mr-1.5 inline-flex size-[18px] align-middle text-[8px]"
                  />
                )}
                <span className="font-semibold text-foreground">{actor.name}</span>
              </>
            )}
            {line.segments.map((segment, i) => (
              <span key={i}>
                {segment.kind === "text" && segment.text === "," ? "" : " "}
                <Segment segment={segment} statusColour={statusColour} />
              </span>
            ))}
            {item.commentId && (
              <>
                {" "}
                <Link
                  href={`/projects/${projectId}/issues/${issueId}/comments/${item.commentId}`}
                  className="whitespace-nowrap text-micro font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  View comment
                </Link>
              </>
            )}
          </p>
          <time
            dateTime={item.at}
            title={new Date(item.at).toLocaleString()}
            className="ml-2 whitespace-nowrap text-micro leading-[22px] text-muted-foreground"
          >
            {activityTime(item.at, now)}
          </time>
        </div>
        {automation && (
          <p className="text-micro italic text-muted-foreground">{actor.name}</p>
        )}
      </div>
    </li>
  );
}
