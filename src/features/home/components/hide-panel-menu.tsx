"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { PANEL_LABEL, type HomePanelId } from "@/features/home/lib/home-layout";
import type { HomeLayoutDto } from "@/features/home/types/home.types";

// Stitch 02's "⋯" on a Home panel. Its one action hides the panel through the
// same saved layout Customize writes (BR-26), so Customize brings it back.
// The layout is read at click time, not from the render, so a change made in
// another tab is not overwritten.
export function HidePanelMenu({ panel }: { panel: HomePanelId }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const label = PANEL_LABEL[panel];

  async function hide() {
    setBusy(true);
    try {
      const layout = await apiRequest<HomeLayoutDto>("/api/home/layout");
      const hidden = layout.hidden.includes(panel) ? layout.hidden : [...layout.hidden, panel];
      await apiRequest("/api/home/layout", { method: "PUT", body: { rows: layout.rows, hidden } });
      toast.success(`${label} hidden. Customize brings it back.`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${label} options`}
        disabled={busy}
        className="ml-1 shrink-0 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        ⋯
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => void hide()}>Hide panel</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
