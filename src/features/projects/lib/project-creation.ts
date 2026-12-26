import { AdminCapability, hasCapability } from "@/features/admin/authz/capabilities";
import type { ProjectCreationPolicyDto } from "@/features/admin/types/admin.types";
import type { Actor } from "@/shared/types/actor";

// Who may create a project, and who reviews requests (ADR-0090, 03_projects
// BR-14/BR-17). Pure, so the service, the pages and the tests all ask the same
// question the same way.

export function canCreateProjects(actor: Actor, policy: ProjectCreationPolicyDto): boolean {
  return policy === "EVERYONE" || hasCapability(actor, AdminCapability.CREATE_PROJECTS);
}

// Independent of the policy: requests made while creation was restricted can
// still be answered after an admin switches back to Everyone.
export function canReviewProjectRequests(actor: Actor): boolean {
  return hasCapability(actor, AdminCapability.CREATE_PROJECTS);
}

// Only someone the policy holds back has anything to ask for.
export function canRequestProjects(actor: Actor, policy: ProjectCreationPolicyDto): boolean {
  return !canCreateProjects(actor, policy);
}

export const CREATE_REFUSED_MESSAGE =
  "Your organization limits who can create projects. Use Request a project to ask for one.";

/** BR-16: each request notifies every reviewer, so one person can't flood them. */
export const MAX_PENDING_REQUESTS = 5;
