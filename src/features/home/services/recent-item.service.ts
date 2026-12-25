import { RecentItemRepository } from "@/features/home/repositories/recent-item.repository";
import { ProjectService } from "@/features/projects/services/project.service";
import { NotFoundError } from "@/shared/lib/errors";
import type { Actor } from "@/shared/types/actor";
import type {
  InteractionTypeDto,
  RecentEntityTypeDto,
} from "@/features/home/types/home.types";

// Records the per-user engagement signal (ADR-0012). Best-effort: it must never
// break or slow the caller's real action (e.g. opening an issue). Swallows
// errors; can move off the request hot path (queue) at scale — see 02_home.md.
export const RecentItemService = {
  async record(
    actor: Actor,
    entityType: RecentEntityTypeDto,
    entityId: string,
    interactionType: InteractionTypeDto,
  ): Promise<void> {
    // A rule has no "continue working" list, and `userId` is a rule id on an
    // automation write (ADR-0050 §4) — inserting it would violate the FK to
    // `users`. The catch below would eat that, which is exactly why it is
    // checked here instead: a swallowed error per automated write is a round
    // trip and a log line for something we already know cannot apply.
    if (actor.automation) return;
    try {
      await RecentItemRepository.record({
        userId: actor.userId,
        entityType,
        entityId,
        interactionType,
      });
    } catch {
      // personalization is best-effort — never surface to the caller
    }
  },

  /**
   * Opening the issue page opens its project too (02_home BR-5). Both rows are
   * written here, the project a millisecond before the issue, so the issue
   * just opened always leads the palette's Recent (12_search BR-10). The
   * project layout's browser-side visit skips these pages: it lands after
   * the server render and would put the project on top at random.
   */
  async recordIssuePage(actor: Actor, projectId: string, issueId: string): Promise<void> {
    if (actor.automation) return;
    const now = Date.now();
    const row = (entityType: RecentEntityTypeDto, entityId: string, at: number) =>
      RecentItemRepository.record({
        userId: actor.userId,
        entityType,
        entityId,
        interactionType: "VIEWED",
        at: new Date(at),
      });
    try {
      await Promise.all([row("PROJECT", projectId, now - 1), row("ISSUE", issueId, now)]);
    } catch {
      // personalization is best-effort — never surface to the caller
    }
  },

  /** 02_home BR-5. Scoped to what the caller can see, like starring (F-1). */
  async recordProjectVisit(actor: Actor, projectId: string): Promise<void> {
    const context = await ProjectService.getContext(projectId);
    if (!context || context.organizationId !== actor.organizationId) {
      throw new NotFoundError("Project not found.");
    }
    await this.record(actor, "PROJECT", projectId, "VIEWED");
  },
};
