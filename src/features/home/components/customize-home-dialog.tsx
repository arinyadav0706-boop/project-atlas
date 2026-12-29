"use client";

import { Suspense, lazy, useEffect, useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { useOpenedOnce } from "@/shared/hooks/use-opened-once";
import { preload, preloadWhenIdle } from "@/shared/lib/preload";
import type { HomePanelId } from "@/features/home/lib/home-layout";
import type { HomeLayoutDto } from "@/features/home/types/home.types";

// Customize Home's button. The dialog (Radix Dialog, the checkboxes) loads
// apart from Home, when the page is idle or the pointer or focus reaches the
// button (PERF-26), and stays mounted from its first opening.
const loadDialog = () => import("@/features/home/components/customize-home-panel");
const CustomizeHomeDialog = lazy(() => loadDialog().then((m) => ({ default: m.CustomizeHomeDialog })));

function warm() {
  preload(loadDialog).catch(() => {
    // Opening the dialog retries the import.
  });
}

export function CustomizeHome({ layout, available }: { layout: HomeLayoutDto; available: HomePanelId[] }) {
  const [open, setOpen] = useState(false);
  const mounted = useOpenedOnce(open);
  useEffect(() => preloadWhenIdle(loadDialog), []);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        onPointerEnter={warm}
        onFocus={warm}
        className="flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <MaterialSymbol name={ms.tune} size={16} className="text-muted-foreground" />
        Customize
      </button>
      {mounted && (
        <Suspense fallback={null}>
          <CustomizeHomeDialog layout={layout} available={available} open={open} onOpenChange={setOpen} />
        </Suspense>
      )}
    </>
  );
}
