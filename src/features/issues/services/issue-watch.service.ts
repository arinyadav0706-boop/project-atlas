import type { Actor } from "@/shared/types/actor";
import { NotFoundError } from "@/shared/lib/errors";
import { IssueService } from "@/features/issues/services/issue.service";
import { IssueRepository } from "@/features/issues/repositories/issue.repository";
import { IssueWatchRepository } from "@/features/issues/repositories/issue-watch.repository";
import { issueAudience } from "@/features/issues/services/issue-audience";
import type { IssueWatchersDto } from "@/features/issues/types/issue.types";

// The eye button (ADR-0063). Anyone who can see the issue may watch it,
// viewers included: watching changes what they hear, not the issue, so it is
// not in the issue's Activity.
export const IssueWatchService = {
  async get(actor: Actor, issueId: string): Promise<IssueWatchersDto> {
    await IssueService.assertVisible(actor, issueId);
    const issue = await IssueRepository.findNotificationContext(issueId);
    if (!issue) throw new NotFoundError("Issue not found.");
    const ids = await issueAudience(issueId, issue);
    const users = await IssueWatchRepository.activeUsers(actor.organizationId, ids);
    // The caller first, so "You" leads the list they just changed.
    const me = users.filter((u) => u.id === actor.userId);
    const others = users.filter((u) => u.id !== actor.userId);
    return {
      watching: me.length > 0,
      count: users.length,
      watchers: [...me, ...others].map((u) => ({
        userId: u.id,
        name: u.name,
        avatarUrl: u.avatarUrl,
      })),
    };
  },

  async set(actor: Actor, issueId: string, watching: boolean): Promise<IssueWatchersDto> {
    await IssueService.assertVisible(actor, issueId);
    await IssueWatchRepository.set(issueId, actor.userId, watching, actor.userId);
    return this.get(actor, issueId);
  },
};
