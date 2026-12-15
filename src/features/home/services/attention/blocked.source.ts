import { HomeRepository } from "@/features/home/repositories/home.repository";
import type { AttentionSource } from "@/features/home/types/attention";
import type { AttentionItemDto } from "@/features/home/types/home.types";
import { shortAgo } from "./ago";

// BR-21: an open blocker was put on my open issue in the last 14 days.
const WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

export const blockedSource: AttentionSource = {
  key: "blocked",

  async collect({ actor, memberProjectIds, limit }): Promise<AttentionItemDto[]> {
    const now = Date.now();
    const links = await HomeRepository.blockersOnMine(memberProjectIds, actor.userId, new Date(now - WINDOW_MS), limit);
    return links.map((l) => ({
      id: `blocked:${l.id}`,
      kind: "BLOCKED" as const,
      title: `${l.target.key} blocked by ${l.source.key}`,
      detail: l.source.title,
      href: `/projects/${l.target.projectId}/issues/${l.target.id}`,
      actorId: l.createdBy,
      occurredAt: l.createdAt.toISOString(),
      occurredAgo: shortAgo(l.createdAt, now),
    }));
  },
};
