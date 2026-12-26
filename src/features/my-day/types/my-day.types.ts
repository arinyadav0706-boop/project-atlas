import type { IssuePriorityDto, IssueStatusDto, IssueTypeDto } from "@/features/issues/types/issue.types";

// My Day (40_my_day, ADR-0093). Days are `YYYY-MM-DD` in the organization's
// time zone.

export interface MyDayIssueDto {
  id: string;
  key: string;
  title: string;
  projectId: string;
  projectName: string;
  type: IssueTypeDto;
  priority: IssuePriorityDto;
  statusName: string;
  statusCategory: IssueStatusDto;
  /** YYYY-MM-DD. */
  dueDate: string | null;
  /** Open and due before the organization's today. */
  overdue: boolean;
  href: string;
}

export interface MyDayItemDto {
  id: string;
  position: number;
  /** Ticked in My Day (BR-6). */
  doneAt: string | null;
  /** Ticked, or the issue is in a DONE-category status. */
  done: boolean;
  /** Done in its project without being ticked here. */
  doneElsewhere: boolean;
  issue: MyDayIssueDto;
}

export interface MyDayCarryOverDto {
  /** The earlier plan the items come from. */
  fromDate: string;
  issues: MyDayIssueDto[];
}

export interface MyDaySuggestionsDto {
  due: MyDayIssueDto[];
  started: MyDayIssueDto[];
  carryOver: MyDayCarryOverDto | null;
}

export interface MyDayDto {
  date: string;
  today: string;
  timeZone: string;
  /** Only today's plan can change (BR-3). */
  editable: boolean;
  items: MyDayItemDto[];
  done: number;
  total: number;
  /** Today only. */
  suggestions: MyDaySuggestionsDto | null;
}

/** BR-7: the workflow move a tick may offer; accepting it is the normal transition. */
export interface MyDayDoneOfferDto {
  issueId: string;
  issueKey: string;
  statusId: string;
  statusName: string;
  version: number;
}

export interface MyDayTickResultDto {
  day: MyDayDto;
  offer: MyDayDoneOfferDto | null;
}

export interface MyDayIssueStateDto {
  date: string;
  item: MyDayItemDto | null;
}
