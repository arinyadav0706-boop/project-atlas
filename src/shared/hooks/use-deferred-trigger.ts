"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { flushSync } from "react-dom";
import { preload, whenIdle } from "@/shared/lib/preload";

// A menu or popover trigger on every page whose Radix code loads on demand
// (PERF-19). The page draws a plain button that looks and reads the same;
// the Radix trigger replaces it when its chunk arrives (idle, hover, focus or
// a click). A swap must not cost a keyboard user their place or a click its
// effect, so focus moves across and an early open is replayed.

export type OpenIntent = "pointer" | "keyboard";

export type Swapped<M> = {
  module: M;
  /** The plain button had focus at the swap; the real trigger takes it. */
  focus: boolean;
  /** Asked to open before the code arrived; the real one opens at once. */
  open: OpenIntent | null;
};

/**
 * `load` must be module-level (one function for the life of the page), as
 * `preload` keys on it. `kind` says which Radix trigger is coming, so the
 * plain button takes the same presses: a menu opens on pointer down and on
 * Enter, Space or ArrowDown; a popover on click.
 */
export function useDeferredTrigger<M>(load: () => Promise<M>, kind: "menu" | "popover") {
  const plainRef = useRef<HTMLButtonElement>(null);
  const intent = useRef<OpenIntent | null>(null);
  const [swapped, setSwapped] = useState<Swapped<M> | null>(null);

  const warm = useCallback(() => {
    preload(load).then(
      (module) => {
        const plain = plainRef.current;
        // Gone: unmounted, or another warm-up already swapped it.
        if (!plain) return;
        // Read focus and swap in one synchronous step, so focus can't move
        // between the reading and the plain button leaving the page.
        const focus = document.activeElement === plain;
        flushSync(() => setSwapped((s) => s ?? { module, focus, open: intent.current }));
      },
      () => {
        // The next hover, focus or click retries the import.
      },
    );
  }, [load]);

  useEffect(() => whenIdle(warm), [warm]);

  function toggle(next: OpenIntent) {
    intent.current = intent.current ? null : next;
    warm();
  }

  const plainProps = {
    ref: plainRef,
    type: "button" as const,
    "aria-expanded": false,
    onPointerEnter: warm,
    onFocus: warm,
    // On pointer down for both kinds: if the code lands between press and
    // release, the click goes to no button (the one pressed has gone), so
    // the press itself is what gets replayed. A second press takes the
    // first back, as the toggle it stands in for would.
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || event.ctrlKey) return;
      toggle("pointer");
      // As Radix's menu trigger does: focus goes to the menu, not the button.
      if (kind === "menu") event.preventDefault();
    },
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key === "Escape") intent.current = null;
      else if (kind === "menu" && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        toggle("keyboard");
      } else if (kind === "menu" && event.key === "ArrowDown") {
        // Also keeps the page from scrolling.
        event.preventDefault();
        intent.current = "keyboard";
        warm();
      }
    },
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      // detail 0 is a click with no pointer behind it: Enter or Space on the
      // popover's button, or a screen reader's activation on either.
      if (event.detail === 0) toggle("keyboard");
    },
  };

  return { swapped, plainProps };
}
