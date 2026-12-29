"use client";

import { useState } from "react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";

// Toggles a project pin (Favorites, ADR-0012). Optimistic; reverts on failure.
export function StarProjectButton({
  projectId,
  initialStarred,
}: {
  projectId: string;
  initialStarred: boolean;
}) {
  const [starred, setStarred] = useState(initialStarred);
  const [pending, setPending] = useState(false);

  async function toggle() {
    if (pending) return;
    const next = !starred;
    setStarred(next);
    setPending(true);
    try {
      await apiRequest(`/api/projects/${projectId}/star`, {
        method: next ? "POST" : "DELETE",
      });
    } catch (error) {
      setStarred(!next); // revert
      toast.error(error instanceof Error ? error.message : "Couldn't update the star.");
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={starred}
      aria-label={starred ? "Unstar project" : "Star project"}
      // Negative margin so the hit area grows without moving the star off
      // Stitch's 8px from the title.
      className={cn(
        "-m-1 inline-flex rounded-md p-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        // 60 of the glyph's 960 units is a 1.25px edge at 20px (see StarShape).
        starred
          ? "text-star stroke-star-edge [stroke-linejoin:round] [stroke-width:60]"
          : "text-star-empty hover:text-foreground",
      )}
    >
      <MaterialSymbol name={starred ? ms.star_fill1_opsz24 : ms.star_opsz24} size={20} />
    </button>
  );
}
