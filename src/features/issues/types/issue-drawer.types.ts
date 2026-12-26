import type { IssueDetailDto, IssueSprintDto } from "@/features/issues/types/issue.types";
import type { CommentPageDto } from "@/features/comments/types/comment.types";
import type { AttachmentListDto } from "@/features/attachments/types/attachment.types";
import type { LabelDto, LabelListDto } from "@/features/labels/types/label.types";
import type {
  ComponentDto,
  ComponentListDto,
} from "@/features/components/types/component.types";
import type { WorkLogPageDto } from "@/features/time-tracking/types/time-tracking.types";
import type { IssueCustomFieldDto } from "@/features/custom-fields/types/custom-field.types";
import type { CodeLinkSummaryDto } from "@/features/code-integration/types/code-integration.types";
import type { ChecklistDto } from "@/features/checklists/types/checklist.types";

export interface IssueDrawerMemberDto {
  userId: string;
  name: string;
  avatarUrl: string | null;
}

/** GET /projects/{projectId}/issues/drawer?key= (04_issues BR-15). */
export interface IssueDrawerDto {
  issue: IssueDetailDto;
  comments: CommentPageDto;
  attachments: AttachmentListDto;
  labels: LabelDto[];
  labelCatalog: LabelListDto;
  components: ComponentDto[];
  componentCatalog: ComponentListDto;
  timeTracking: WorkLogPageDto;
  customFields: IssueCustomFieldDto[];
  development: CodeLinkSummaryDto;
  checklist: ChecklistDto;
  members: IssueDrawerMemberDto[];
  sprints: IssueSprintDto[];
}
