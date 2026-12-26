/**
 * Where one comment lives (audit I-13). A root opens its thread page; a reply
 * has no thread of its own (ADR-0038 §4), so it opens its root's thread at
 * the reply. Used by the comment's timestamp, "Copy link", Home's mentions
 * and the Inbox and bell (ADR-0086).
 */
export function commentPermalink(
  projectId: string,
  issueId: string,
  comment: { id: string; parentCommentId: string | null },
): string {
  const thread = `/projects/${projectId}/issues/${issueId}/comments`;
  return comment.parentCommentId
    ? `${thread}/${comment.parentCommentId}#comment-${comment.id}`
    : `${thread}/${comment.id}`;
}
