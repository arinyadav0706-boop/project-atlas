"use client";

import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { preload, preloadWhenIdle } from "@/shared/lib/preload";
import type { SearchRecentItem } from "@/features/search/types/search.types";

// Global command palette (12_search.md, ADR-0021 §4, ADR-0077). Hand-rolled —
// no palette dependency. ⌘K / Ctrl-K or the top-bar pill opens it. The pill
// and the shortcut load with every page; the open palette loads apart
// (PERF-16), when the page is idle or as soon as ⌘/Ctrl is pressed, so the
// first ⌘K still opens it.
const loadPanel = () => import("./search-palette-panel");
const PalettePanel = lazy(() => loadPanel().then((m) => ({ default: m.PalettePanel })));

function warm() {
  preload(loadPanel).catch(() => {
    // Opening the palette retries the import.
  });
}

export function SearchPalette() {
  const [open, setOpen] = useState(false);
  // Kept between opens so Recent shows at once; the panel refreshes it.
  const [recent, setRecent] = useState<SearchRecentItem[]>([]);
  const returnFocus = useRef<HTMLElement | null>(null);

  const openPalette = useCallback(() => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    // Back to where the person was, after the overlay unmounts.
    const target = returnFocus.current;
    requestAnimationFrame(() => target?.focus());
  }, []);

  useEffect(() => preloadWhenIdle(loadPanel), []);

  // ⌘K / Ctrl-K toggles the palette from anywhere.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Meta" || event.key === "Control") {
        warm();
        return;
      }
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        if (open) close();
        else openPalette();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, close, openPalette]);

  return (
    <>
      <button
        type="button"
        onClick={openPalette}
        onPointerEnter={warm}
        onFocus={warm}
        aria-label="Search"
        aria-keyshortcuts="Meta+K Control+K"
        className="flex h-9 w-full items-center gap-2 rounded-full border border-border bg-surface-sunken px-3 text-xs text-muted-foreground transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <MaterialSymbol name={ms.search} size={18} />
        <span className="hidden flex-1 truncate text-left sm:inline">Search</span>
        <kbd className="hidden rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
          ⌘K
        </kbd>
      </button>
      {open && (
        // The panel's own backdrop, so a first ⌘K answers at once even if
        // the panel is still arriving.
        <Suspense
          fallback={
            <div
              aria-busy
              className="fixed inset-0 z-50 bg-[rgba(11,13,18,0.32)] backdrop-blur-[2px]"
              onMouseDown={close}
            />
          }
        >
          <PalettePanel onClose={close} recent={recent} onRecent={setRecent} />
        </Suspense>
      )}
    </>
  );
}
