"use client";

import { useState } from "react";
import { TimeTrackingProvider } from "@/features/time-tracking/components/time-tracking-provider";
import { TimeTrackingCard } from "@/features/time-tracking/components/time-tracking-card";
import { IssueTabs, type IssueTab } from "./issue-tabs";
import { IssueEditLockProvider } from "./issue-edit-lock";
import type { WorkLogPageDto } from "@/features/time-tracking/types/time-tracking.types";

// The two columns of Stitch 11: a 760px main column (sections, then the tabs)
// and a 320px sidebar (Details, Time tracking, created and updated). Client
// only for what the two columns share: the open tab, which the sidebar's
// "+ Log time" switches, and the time-tracking state both show.

export function IssuePageBody({
  issueId,
  projectId,
  timeTracking,
  commentCount,
  sections,
  comments,
  details,
  meta,
}: {
  issueId: string;
  projectId: string;
  timeTracking: WorkLogPageDto;
  commentCount: number;
  /** Title, description, subtasks, links, development, attachments. */
  sections: React.ReactNode;
  comments: React.ReactNode;
  details: React.ReactNode;
  meta: React.ReactNode;
}) {
  const [tab, setTab] = useState<IssueTab>("comments");
  return (
    <IssueEditLockProvider>
      <TimeTrackingProvider issueId={issueId} initial={timeTracking}>
        <div className="flex flex-col items-start gap-8 p-4 md:p-8 lg:flex-row">
          <div className="flex w-full min-w-0 flex-col gap-7 lg:max-w-[760px] lg:flex-1">
            {sections}
            <IssueTabs
              issueId={issueId}
              projectId={projectId}
              commentCount={commentCount}
              comments={comments}
              tab={tab}
              onTab={setTab}
            />
          </div>
          <aside
            aria-label="Issue details"
            className="flex w-full flex-col gap-4 lg:w-[320px] lg:min-w-[320px]"
          >
            {details}
            <TimeTrackingCard onLogTime={() => setTab("time")} />
            {meta}
          </aside>
        </div>
      </TimeTrackingProvider>
    </IssueEditLockProvider>
  );
}
