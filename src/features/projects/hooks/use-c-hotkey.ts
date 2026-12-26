"use client";

import { useEffect } from "react";

/**
 * The Projects page's C key: Create project, or Request a project for someone
 * who can't create (ADR-0090). One button per page owns it.
 */
export function useCHotkey(enabled: boolean, onPress: () => void) {
  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "c" || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      // Not while typing, and not in an open menu or dialog, where a letter
      // already means something.
      if (
        target?.closest(
          "input, textarea, select, [contenteditable], [role=menu], [role=listbox], [role=dialog], [role=alertdialog]",
        )
      ) {
        return;
      }
      event.preventDefault();
      onPress();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, onPress]);
}
