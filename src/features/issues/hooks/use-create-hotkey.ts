"use client";

import { useEffect, useRef } from "react";

// `C` opens Create issue from anywhere (UI-37). It lives apart from the dialog
// so the top bar can listen for it before the dialog's code has loaded
// (PERF-16).
export function useCreateHotkey(enabled: boolean, onOpen: () => void) {
  const open = useRef(onOpen);
  useEffect(() => {
    open.current = onOpen;
  }, [onOpen]);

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
      // A page with its own C claims it first (Projects: create a project),
      // whichever listener happened to register first; so decide only after
      // every listener has seen the key.
      setTimeout(() => {
        if (!event.defaultPrevented) open.current();
      });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
