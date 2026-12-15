"use client";

import { useId, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { ActivityFeed } from "@/features/issues/components/activity/activity-feed";
import { TimeTab } from "@/features/time-tracking/components/time-tab";

// Comments · Activity · Time under the issue's sections (Stitch 11, 10b-10d).
// Comments stay mounted when hidden, so a half-written comment survives a look
// at the activity; Activity loads only when first opened.

export type IssueTab = "comments" | "activity" | "time";

export function IssueTabs({
  issueId,
  projectId,
  commentCount,
  comments,
  tab,
  onTab,
}: {
  issueId: string;
  projectId: string;
  commentCount: number;
  /** The comments section, rendered by the caller with its server data. */
  comments: React.ReactNode;
  tab: IssueTab;
  onTab: (tab: IssueTab) => void;
}) {
  const id = useId();
  const [activityOpened, setActivityOpened] = useState(tab === "activity");
  const tabs: { key: IssueTab; label: string; count?: number }[] = [
    { key: "comments", label: "Comments", count: commentCount },
    { key: "activity", label: "Activity" },
    { key: "time", label: "Time" },
  ];

  function select(next: IssueTab) {
    if (next === "activity") setActivityOpened(true);
    onTab(next);
  }

  return (
    <div className="flex flex-col gap-5">
      <div
        role="tablist"
        aria-label="Issue history"
        className="mt-2 flex gap-6 border-b border-border"
        onKeyDown={(e) => {
          // Arrow keys move between tabs, as the tabs pattern expects.
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          const i = tabs.findIndex((t) => t.key === tab);
          const next =
            tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]!;
          select(next.key);
          document.getElementById(`${id}-${next.key}-tab`)?.focus();
        }}
      >
        {tabs.map((t) => {
          const active = t.key === tab;
          return (
            <button
              key={t.key}
              id={`${id}-${t.key}-tab`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${id}-${t.key}`}
              tabIndex={active ? 0 : -1}
              onClick={() => select(t.key)}
              className={cn(
                "-mb-px flex items-center gap-1.5 border-b-2 pb-2.5 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                active
                  ? "border-brand font-semibold text-accent"
                  : "border-transparent font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
              {t.count !== undefined && t.count > 0 && (
                <span className="rounded-full bg-accent-tint px-1.5 py-px text-[11px] tabular-nums text-accent">
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${id}-comments`}
        aria-labelledby={`${id}-comments-tab`}
        hidden={tab !== "comments"}
      >
        {comments}
      </div>
      <div
        role="tabpanel"
        id={`${id}-activity`}
        aria-labelledby={`${id}-activity-tab`}
        hidden={tab !== "activity"}
      >
        {activityOpened && <ActivityFeed issueId={issueId} projectId={projectId} />}
      </div>
      <div
        role="tabpanel"
        id={`${id}-time`}
        aria-labelledby={`${id}-time-tab`}
        hidden={tab !== "time"}
      >
        {tab === "time" && <TimeTab />}
      </div>
    </div>
  );
}
