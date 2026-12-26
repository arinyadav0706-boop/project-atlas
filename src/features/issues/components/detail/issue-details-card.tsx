"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { statusPillClass } from "@/features/issues/components/issue-list-parts";
import { DETAIL_VALUE, SidebarCard } from "./detail-ui";
import { DetailRow } from "./detail-row";
import {
  AssigneeItems,
  DayValue,
  EpicValue,
  Person,
  Picker,
  PriorityItems,
  PriorityValue,
  ReporterItems,
  SprintItems,
  StatusItems,
  StoryPointItems,
  canHaveEpic,
  canHavePoints,
  pointsLabel,
  canPlanSprint,
  useIssueWrites,
  type DetailMember,
} from "./issue-fields";
import type { IssueDetailDto, IssueSprintDto } from "@/features/issues/types/issue.types";

// Stitch 11's Details card: status, assignee, reporter, priority, sprint, epic,
// labels, components, start and due dates, then the project's custom fields
// (04_issues BR-15). Every value is edited where it is shown and saves on its
// own (issue-fields.tsx).

export function IssueDetailsCard({
  projectId,
  issue,
  members,
  sprints,
  thisYear,
  classification,
  customFields,
}: {
  projectId: string;
  issue: IssueDetailDto;
  members: DetailMember[];
  /** The project's sprints; only open ones are offered. */
  sprints: IssueSprintDto[];
  /** Passed in so render stays pure (the clock is read on the server). */
  thisYear: number;
  /** The Labels and Components rows. */
  classification: React.ReactNode;
  /** The custom-field rows, when the project has any. */
  customFields?: React.ReactNode;
}) {
  const { locked, canEdit, patch, changeStatus, setSprint, setDay } =
    useIssueWrites(issue);

  return (
    <SidebarCard title="Details">
      <DetailRow label="Status">
        {canEdit ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={locked}
                aria-label={`Status: ${issue.workflowStatus.name}`}
                className={cn(
                  "inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[12px] font-semibold transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50",
                  statusPillClass(issue.workflowStatus.color),
                )}
              >
                <span className="text-[9px]" aria-hidden>
                  ●
                </span>
                <span className="truncate">{issue.workflowStatus.name}</span>
                <span className="text-[10px]" aria-hidden>
                  ▾
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-[220px]">
              <StatusItems issue={issue} onPick={(s) => void changeStatus(s)} />
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[12px] font-semibold",
              statusPillClass(issue.workflowStatus.color),
            )}
          >
            <span className="text-[9px]" aria-hidden>
              ●
            </span>
            {issue.workflowStatus.name}
          </span>
        )}
      </DetailRow>

      <DetailRow label="Assignee">
        <Picker
          label="Assignee"
          enabled={canEdit}
          busy={locked}
          value={<Person person={issue.assignee} empty="Unassigned" />}
        >
          <AssigneeItems issue={issue} members={members} onPick={patch} />
        </Picker>
      </DetailRow>

      {/* Leads only (BR-16); the server checks again. */}
      <DetailRow label="Reporter">
        <Picker
          label="Reporter"
          enabled={canEdit && issue.canChangeReporter}
          busy={locked}
          value={<Person person={issue.reporter} empty="—" />}
        >
          <ReporterItems issue={issue} members={members} onPick={patch} />
        </Picker>
      </DetailRow>

      <DetailRow label="Priority">
        <Picker
          label="Priority"
          enabled={canEdit}
          busy={locked}
          value={<PriorityValue priority={issue.priority} />}
        >
          <PriorityItems issue={issue} onPick={patch} />
        </Picker>
      </DetailRow>

      {/* Points drive velocity and the sprint's scope, so they are shown and
          set here like any other field (audit I-6), not only in Edit issue. */}
      {canHavePoints(issue) && (
        <DetailRow label="Story points">
          <Picker
            label="Story points"
            enabled={canEdit}
            busy={locked}
            value={
              issue.storyPoints !== null ? (
                <span className={cn(DETAIL_VALUE, "tabular-nums")}>
                  {pointsLabel(issue.storyPoints)}
                </span>
              ) : (
                <span className="text-[13px] text-muted-foreground">None</span>
              )
            }
          >
            <StoryPointItems issue={issue} onPick={patch} />
          </Picker>
        </DetailRow>
      )}

      <DetailRow label="Sprint">
        <Picker
          label="Sprint"
          enabled={canEdit && canPlanSprint(issue)}
          busy={locked}
          value={
            issue.sprint ? (
              <span className={DETAIL_VALUE}>{issue.sprint.name}</span>
            ) : (
              <span className="text-[13px] text-muted-foreground">Backlog</span>
            )
          }
        >
          <SprintItems issue={issue} sprints={sprints} onPick={setSprint} />
        </Picker>
      </DetailRow>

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

      {classification}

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

      {customFields}
    </SidebarCard>
  );
}
