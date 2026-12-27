import type { ProjectCreationPolicyDto } from "@/features/admin/types/admin.types";

// DTOs for project requests (ADR-0090). Never the Prisma model.

export const PROJECT_REQUEST_STATUSES = ["PENDING", "APPROVED", "DECLINED", "CANCELLED"] as const;
export const REQUEST_REASON_MAX = 500;

export type ProjectRequestStatusDto = (typeof PROJECT_REQUEST_STATUSES)[number];

export interface ProjectRequestDto {
  id: string;
  name: string;
  key: string | null;
  reason: string;
  status: ProjectRequestStatusDto;
  createdAt: string;
  requester: { id: string; name: string; email: string; avatarUrl: string | null };
  decidedBy: { id: string; name: string } | null;
  decidedAt: string | null;
  declineReason: string | null;
  /** The project an approval made, while it isn't deleted. */
  project: { id: string; key: string; name: string } | null;
}

export interface ProjectRequestPageDto {
  data: ProjectRequestDto[];
  pagination: { page: number; pageSize: number; total: number };
  /** Per status in this view, whatever the status filter. */
  counts: Record<ProjectRequestStatusDto, number>;
}

/** What the Projects page needs to show Create or Request (BR-15, BR-22). */
export interface ProjectCreationContextDto {
  policy: ProjectCreationPolicyDto;
  canCreate: boolean;
  canReview: boolean;
  /** Pending requests a reviewer can answer; 0 for everyone else. */
  pendingToReview: number;
  /** The caller's own pending requests, newest first. */
  mine: ProjectRequestDto[];
}
