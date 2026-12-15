import { cache } from "react";
import { HomeLayoutRepository } from "@/features/home/repositories/home-layout.repository";
import { DEFAULT_LAYOUT, isDefaultLayout, normalizeLayout, type HomeLayout } from "@/features/home/lib/home-layout";
import type { HomeLayoutInput } from "@/features/home/validation/home-layout.schemas";
import type { HomeLayoutDto } from "@/features/home/types/home.types";
import type { Actor } from "@/shared/types/actor";

// Customize Home (ADR-0068, 02_home BR-26). Every call acts on the signed-in
// person's own layout; there is no way to name someone else. The layout is a
// display preference applied after BR-22, so nothing here decides who may see
// a team panel.

// One read per request, shared by the page and its sections.
const layoutOf = cache(async (userId: string): Promise<HomeLayoutDto> => {
  const saved = await HomeLayoutRepository.find(userId);
  const layout = saved === null ? DEFAULT_LAYOUT : normalizeLayout(saved);
  return { ...layout, customized: saved !== null && !isDefaultLayout(layout) };
});

export const HomeLayoutService = {
  get(actor: Actor): Promise<HomeLayoutDto> {
    return layoutOf(actor.userId);
  },

  async save(actor: Actor, input: HomeLayoutInput): Promise<HomeLayoutDto> {
    const layout: HomeLayout = normalizeLayout(input);
    // Saving the default is a reset: there is nothing to keep.
    if (isDefaultLayout(layout)) {
      await HomeLayoutRepository.reset(actor.userId);
      return { ...layout, customized: false };
    }
    await HomeLayoutRepository.save(actor.userId, { rows: layout.rows, hidden: layout.hidden });
    return { ...layout, customized: true };
  },

  async reset(actor: Actor): Promise<void> {
    await HomeLayoutRepository.reset(actor.userId);
  },
};
