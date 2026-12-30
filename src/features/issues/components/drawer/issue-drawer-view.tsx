"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { toast } from "@/shared/lib/toast";
import { relativeTime } from "@/shared/lib/relative-time";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { IssueRefreshProvider } from "@/features/issues/components/detail/issue-refresh";
import { IssueEditLockProvider } from "@/features/issues/components/detail/issue-edit-lock";
import { IssueSurfaceProvider } from "@/features/issues/components/detail/issue-surface";
import {
  DetailRow,
  StackedDetailRows,
} from "@/features/issues/components/detail/detail-row";
import {
  BAR_BUTTON,
  IssueActionsMenu,
} from "@/features/issues/components/detail/issue-actions-menu";
import { IssueTitle } from "@/features/issues/components/detail/issue-title";
import { WatchButton } from "@/features/issues/components/detail/watch-button";
import { AddToMyDayButton } from "@/features/my-day/components/add-to-my-day-button";
import {
  DayValue,
  EpicValue,
  Person,
  Picker,
  ReporterItems,
  canHaveEpic,
  formatDay,
  useIssueWrites,
} from "@/features/issues/components/detail/issue-fields";
import { useOrgTimeZone } from "@/shared/hooks/use-org-today";
import { resolvedDay } from "@/features/issues/lib/resolved-day";
import { IssueDescription } from "@/features/issues/components/issue-description";
import { IssueClassification } from "@/features/issues/components/issue-classification";
import { SubtaskPanel } from "@/features/issues/components/subtask-panel";
import { ChecklistProvider } from "@/features/checklists/components/checklist-provider";
import { ChecklistPanel } from "@/features/checklists/components/checklist-panel";
import { EpicChildren } from "@/features/issues/components/detail/epic-children";
import { ActivityFeed } from "@/features/issues/components/activity/activity-feed";
import { LinkPanel } from "@/features/dependencies/components/link-panel";
import { DevelopmentPanel } from "@/features/code-integration/components/development-panel";
import { AttachmentsSection } from "@/features/attachments/components/attachments-section";
import { CommentsSection } from "@/features/comments/components/comments-section";
import { IssueCustomFields } from "@/features/custom-fields/components/issue-custom-fields";
import { TimeTrackingProvider } from "@/features/time-tracking/components/time-tracking-provider";
import { TimeTab } from "@/features/time-tracking/components/time-tab";
import { IssueControlRow } from "./issue-control-row";
import { useIssueDrawerLink } from "./use-issue-drawer-link";
import { withDrawerIssue } from "@/features/issues/lib/issue-drawer-url";
import type { IssueDrawerDto } from "@/features/issues/types/issue-drawer.types";

// The drawer's content (Stitch 10, 10b, 10c, 10d): header with breadcrumb and
// actions, title, the control row, then Details · Comments · Activity · Time.
// The sections are the issue page's own, set smaller (issue-surface.tsx).

type DrawerTab = "details" | "comments" | "activity" | "time";

const CREATED = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function IssueDrawerView({
  projectId,
  projectName,
  viewerId,
  data,
  thisYear,
  refresh,
  onDeleted,
}: {
  projectId: string;
  projectName: string;
  viewerId: string;
  data: IssueDrawerDto;
  /** Read when the data arrived, so render stays pure. */
  thisYear: number;
  /** Refetches the drawer and refreshes the page behind it. */
  refresh: () => Promise<void>;
  onDeleted: () => void;
}) {
  const { issue } = data;
  const id = useId();
  const [tab, setTab] = useState<DrawerTab>("details");
  const [activityOpened, setActivityOpened] = useState(false);
  const drawerLink = useIssueDrawerLink();
  const me = data.members.find((m) => m.userId === viewerId);
  const pathname = usePathname();
  const search = useSearchParams();
  const fullPage = `/projects/${projectId}/issues/${issue.id}`;
  // Opened over the Issues list, the page takes the list's query along, so
  // its arrows walk the same list (04_issues BR-14).
  const onList = /^\/projects\/[^/]+\/issues\/?$/.test(pathname);
  const fullPageHref = onList
    ? withDrawerIssue(fullPage, search.toString(), null)
    : fullPage;
  const via = issue.parent ?? issue.epic;

  const tabs: { key: DrawerTab; label: string; count?: number }[] = [
    { key: "details", label: "Details" },
    { key: "comments", label: "Comments", count: data.comments.allCount },
    { key: "activity", label: "Activity" },
    { key: "time", label: "Time" },
  ];

  function select(next: DrawerTab) {
    if (next === "activity") setActivityOpened(true);
    setTab(next);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${fullPage}`);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link.");
    }
  }

  return (
    <IssueRefreshProvider refresh={refresh}>
      <IssueEditLockProvider>
        <TimeTrackingProvider issueId={issue.id} initial={data.timeTracking}>
          <IssueSurfaceProvider surface="drawer" projectId={projectId}>
            {/* The title's "3/7" chip and the Checklist section share one list. */}
            <ChecklistProvider initial={data.checklist}>
            {/* Names the dialog; a span, as the visible title is the heading. */}
            <DialogPrimitive.Title asChild>
              <span className="sr-only">
                {issue.key} {issue.title}
              </span>
            </DialogPrimitive.Title>

            <header className="shrink-0 border-b border-border px-6 pt-6">
              <div className="mb-4 flex items-center justify-between gap-3">
                {/* A phone keeps only the key: the project and parent links,
                    truncated beside four buttons, read as bare slashes. */}
                <nav
                  aria-label="Issue location"
                  className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground"
                >
                  <Link
                    href={`/projects/${projectId}/issues`}
                    className="truncate rounded hover:text-foreground max-sm:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    {projectName}
                  </Link>
                  {/* Stitch's #9FA0B5: the slash is decoration, hidden from
                      assistive tech, so it needs no text contrast. */}
                  <span className="text-[#9FA0B5] max-sm:hidden dark:text-hint" aria-hidden>
                    /
                  </span>
                  {via && (
                    <>
                      <Link
                        {...drawerLink(via.key)}
                        className="truncate rounded hover:text-foreground max-sm:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      >
                        {via.title}
                      </Link>
                      <span
                        className="text-[#9FA0B5] max-sm:hidden dark:text-hint"
                        aria-hidden
                      >
                        /
                      </span>
                    </>
                  )}
                  <span className="shrink-0 rounded-[6px] bg-accent-tint px-[7px] py-0.5 font-mono text-[11px] font-semibold text-accent">
                    {issue.key}
                  </span>
                </nav>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Copy link"
                    onClick={copyLink}
                    className={BAR_BUTTON}
                  >
                    <MaterialSymbol
                      name={ms.link}
                      size={18}
                      className="text-muted-foreground"
                    />
                  </button>
                  <WatchButton issueId={issue.id} version={issue.version} />
                  <AddToMyDayButton issueId={issue.id} className={BAR_BUTTON} />
                  <Link
                    href={fullPageHref}
                    aria-label="Open full page"
                    className={BAR_BUTTON}
                  >
                    <MaterialSymbol
                      name={ms.open_in_full}
                      size={16}
                      className="text-muted-foreground"
                    />
                  </Link>
                  <IssueActionsMenu
                    projectId={projectId}
                    issue={issue}
                    members={data.members}
                    onDeleted={onDeleted}
                  />
                  <DialogPrimitive.Close
                    aria-label="Close"
                    className="ml-1 flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <MaterialSymbol name={ms.close} size={18} />
                  </DialogPrimitive.Close>
                </div>
              </div>

              <div className="mb-[18px]">
                <IssueTitle issue={issue} size="drawer" />
              </div>

              <div className="mb-4">
                <IssueControlRow
                  issue={issue}
                  members={data.members}
                  sprints={data.sprints}
                  thisYear={thisYear}
                />
              </div>

              <div
                role="tablist"
                aria-label="Issue"
                className="-mb-px flex gap-6"
                onKeyDown={(e) => {
                  // Arrow keys move between tabs, as the tabs pattern expects.
                  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                  const i = tabs.findIndex((t) => t.key === tab);
                  const next =
                    tabs[
                      (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length
                    ]!;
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
                        "flex items-center gap-1.5 border-b-2 pb-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                        active
                          ? "border-brand font-semibold text-accent"
                          : "border-transparent font-medium text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t.label}
                      {t.count !== undefined && t.count > 0 && (
                        <span className="rounded-full bg-muted px-1.5 py-px text-[11px] font-semibold tabular-nums text-muted-foreground">
                          {t.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </header>

            <div
              role="tabpanel"
              id={`${id}-details`}
              aria-labelledby={`${id}-details-tab`}
              hidden={tab !== "details"}
              // A class, not only the attribute: `sm:flex` would override it.
              className={cn(
                "min-h-0 flex-1 overflow-y-auto sm:overflow-hidden",
                tab === "details" ? "sm:flex" : "hidden",
              )}
            >
              <div className="flex flex-col gap-6 px-6 pb-10 pt-5 sm:w-[380px] sm:min-w-[380px] sm:overflow-y-auto sm:border-r sm:border-border sm:pl-6 sm:pr-5">
                <IssueDescription issue={issue} />
                <ChecklistPanel projectId={projectId} />
                {issue.type === "EPIC" && (
                  <EpicChildren
                    projectId={projectId}
                    epicId={issue.id}
                    items={issue.children}
                    total={issue.childCount}
                    done={issue.childDoneCount}
                    canAdd={issue.canEdit}
                  />
                )}
                {issue.canHaveSubtasks && (
                  <SubtaskPanel
                    projectId={projectId}
                    parentId={issue.id}
                    parentKey={issue.key}
                    members={data.members}
                    statuses={issue.allowedStatuses}
                    subtasks={issue.subtasks}
                    progress={issue.subtaskProgress}
                    canEdit={issue.canEdit}
                  />
                )}
                <LinkPanel
                  issueId={issue.id}
                  links={issue.links}
                  canEdit={issue.canEdit}
                />
                <DevelopmentPanel
                  issueId={issue.id}
                  projectId={projectId}
                  issueKey={issue.key}
                  variant="drawer"
                  initial={data.development}
                />
                <AttachmentsSection issueId={issue.id} initial={data.attachments} />
              </div>
              <MetaColumn data={data} projectId={projectId} thisYear={thisYear} />
            </div>

            <div
              role="tabpanel"
              id={`${id}-comments`}
              aria-labelledby={`${id}-comments-tab`}
              hidden={tab !== "comments"}
              className="min-h-0 flex-1 overflow-y-auto p-6"
            >
              {/* Mounted while hidden, so a half-written comment survives a
                  look at the details. */}
              <CommentsSection
                issueId={issue.id}
                projectId={projectId}
                initialPage={data.comments}
                variant="drawer"
                viewer={me ? { name: me.name, avatarUrl: me.avatarUrl } : undefined}
                maxUploadBytes={data.attachments.maxUploadBytes}
              />
            </div>

            <div
              role="tabpanel"
              id={`${id}-activity`}
              aria-labelledby={`${id}-activity-tab`}
              hidden={tab !== "activity"}
              className="min-h-0 flex-1 overflow-y-auto p-6"
            >
              {activityOpened && (
                <ActivityFeed issueId={issue.id} projectId={projectId} />
              )}
            </div>

            <div
              role="tabpanel"
              id={`${id}-time`}
              aria-labelledby={`${id}-time-tab`}
              hidden={tab !== "time"}
              className="min-h-0 flex-1 overflow-y-auto bg-[#FAFAFA] p-6 dark:bg-surface-sunken"
            >
              {/* The tab has its own summary at the top (Stitch 10c). */}
              {tab === "time" && <TimeTab />}
            </div>
            </ChecklistProvider>
          </IssueSurfaceProvider>
        </TimeTrackingProvider>
      </IssueEditLockProvider>
    </IssueRefreshProvider>
  );
}

/** Stitch 10's right column: each value under its label. */
function MetaColumn({
  data,
  projectId,
  thisYear,
}: {
  data: IssueDrawerDto;
  projectId: string;
  thisYear: number;
}) {
  const { issue } = data;
  const { locked, canEdit, patch, setDay } = useIssueWrites(issue);
  // The organization's day (BR-17), as the Completed filter counts it.
  const resolved = resolvedDay(issue.resolvedAt, useOrgTimeZone());

  return (
    <aside
      aria-label="Details"
      className="flex flex-col gap-4 border-t border-border bg-[#FAFBFD] px-6 pb-10 pt-5 dark:bg-surface-sunken sm:min-w-0 sm:flex-1 sm:overflow-y-auto sm:border-t-0 sm:px-5"
    >
      <StackedDetailRows>
        {/* Leads only (04_issues BR-16); the server checks again. */}
        <DetailRow label="Reporter">
          <Picker
            label="Reporter"
            enabled={canEdit && issue.canChangeReporter}
            busy={locked}
            value={<Person person={issue.reporter} empty="—" />}
          >
            <ReporterItems issue={issue} members={data.members} onPick={patch} />
          </Picker>
        </DetailRow>
        <IssueClassification
          variant="rows"
          projectId={issue.projectId}
          issueId={issue.id}
          canWrite={issue.canEdit}
          initialLabels={data.labels}
          labelCatalog={data.labelCatalog}
          initialComponents={data.components}
          componentCatalog={data.componentCatalog}
        />
        {canHaveEpic(issue) && (
          <DetailRow label="Epic">
            <EpicValue
              projectId={projectId}
              epic={issue.epic}
              enabled={canEdit}
              busy={locked}
              onChange={(epicId) => patch({ epicId })}
            />
          </DetailRow>
        )}
        <DetailRow label="Start date">
          <DayValue
            label="Start date"
            value={issue.startDate}
            thisYear={thisYear}
            enabled={canEdit}
            busy={locked}
            onChange={(day) => setDay("startDate", day)}
          />
        </DetailRow>
        {/* Also the header pill; here it can be cleared too. */}
        <DetailRow label="Due date">
          <DayValue
            label="Due date"
            value={issue.dueDate?.slice(0, 10) ?? null}
            thisYear={thisYear}
            enabled={canEdit}
            busy={locked}
            overdue={issue.dueOverdue === true}
            onChange={(day) => setDay("dueDate", day)}
          />
        </DetailRow>
        {data.customFields.length > 0 && (
          <IssueCustomFields
            variant="rows"
            issueId={issue.id}
            initial={data.customFields}
            members={data.members}
            canEdit={issue.canEdit}
          />
        )}
        <DetailRow label="Created">
          <span className="text-[13px] text-muted-foreground">
            {CREATED.format(new Date(issue.createdAt))}
          </span>
        </DetailRow>
        {resolved && (
          <DetailRow label="Resolved">
            <span className="text-[13px] text-muted-foreground">{formatDay(resolved, thisYear)}</span>
          </DetailRow>
        )}
        <DetailRow label="Updated">
          <span className="text-[13px] text-muted-foreground">
            {relativeTime(issue.updatedAt)}
          </span>
        </DetailRow>
      </StackedDetailRows>
    </aside>
  );
}
