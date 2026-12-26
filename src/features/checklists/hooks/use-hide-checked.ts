import { useCallback, useSyncExternalStore } from "react";

// "Hide checked items" (41_checklists BR-14): one setting per browser, every
// issue. Kept in localStorage rather than on the issue or the profile — it is
// how this person likes to read a list, not a fact about the list.

const KEY = "eagles:checklist-hide-checked";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changing it.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    // Storage refused (private mode, policy): show everything.
    return false;
  }
}

export function useHideChecked(): [boolean, (next: boolean) => void] {
  const hide = useSyncExternalStore(subscribe, read, () => false);
  const set = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(KEY, next ? "1" : "0");
    } catch {
      // Storage refused: the setting can't be kept, so the list stays as it is.
    }
    listeners.forEach((l) => l());
  }, []);
  return [hide, set];
}
