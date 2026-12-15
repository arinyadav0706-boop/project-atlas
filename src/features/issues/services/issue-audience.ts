import { IssueWatchRepository } from "@/features/issues/repositories/issue-watch.repository";
import { CommentRepository } from "@/features/comments/repositories/comment.repository";

/**
 * Who hears about an issue's status changes and new comments (ADR-0063,
 * 10_notifications BR-5): participants (reporter, assignee, commenters) plus
 * people watching it, minus people who unwatched it. An unwatch outranks
 * participation, so commenting again doesn't re-subscribe anyone.
 *
 * The caller passes the assignee and reporter it already loaded. Ids only:
 * the notification fan-out drops the actor and anyone inactive or with
 * notifications off.
 */
export async function issueAudience(
  issueId: string,
  people: { assigneeId: string | null; reporterId: string | null },
): Promise<string[]> {
  const [commenters, rows] = await Promise.all([
    CommentRepository.participantIds(issueId),
    IssueWatchRepository.rows(issueId),
  ]);
  const ids = new Set<string>(commenters);
  if (people.assigneeId) ids.add(people.assigneeId);
  if (people.reporterId) ids.add(people.reporterId);
  for (const row of rows) {
    if (row.watching) ids.add(row.userId);
    else ids.delete(row.userId);
  }
  return [...ids];
}
