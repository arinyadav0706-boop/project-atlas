import { HomeRepository } from "@/features/home/repositories/home.repository";
import { plainPreview } from "@/features/comments/lib/mentions";
import { commentPermalink } from "@/features/comments/lib/permalink";
import type { AttentionSource } from "@/features/home/types/attention";
import type { AttentionItemDto } from "@/features/home/types/home.types";
import { shortAgo } from "./ago";

// BR-21: someone @mentioned me in a comment in the last 14 days.
const WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

export const mentionSource: AttentionSource = {
  key: "mention",

  async collect({ actor, memberProjectIds, limit }): Promise<AttentionItemDto[]> {
    const now = Date.now();
    const rows = await HomeRepository.mentionsOfMe(memberProjectIds, actor.userId, new Date(now - WINDOW_MS), limit);
    return rows.map((m) => {
      const { issue } = m.comment;
      // A rule's comment has no author (08_comments BR-9).
      const who = m.comment.author?.name.split(" ")[0] ?? (m.comment.automationRuleId ? "An automation" : "Someone");
      return {
        id: `mention:${m.id}`,
        kind: "MENTION" as const,
        title: `Mentioned in ${issue.key}`,
        detail: `${who}: "${plainPreview(m.comment.body, 80)}"`,
        // The comment itself, not the top of the issue (H-9, 08_comments); a
        // reply opens inside its root's thread, its only page.
        href: commentPermalink(issue.projectId, issue.id, m.comment),
        actorId: m.comment.authorId,
        occurredAt: m.createdAt.toISOString(),
        occurredAgo: shortAgo(m.createdAt, now),
      };
    });
  },
};
