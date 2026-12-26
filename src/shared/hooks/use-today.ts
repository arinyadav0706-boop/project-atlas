"use client";

import { useMemo, useSyncExternalStore } from "react";
import { localToday, toDayString } from "@/shared/lib/day";

// The reader's today (audit P-20), safe to render on the server: the server
// knows only UTC, so hydration starts from the UTC day and React switches to
// the local day straight after, without a mismatch. A tab left open past
// midnight picks up the new day when it becomes visible again.

function subscribe(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  window.addEventListener("focus", onChange);
  return () => {
    document.removeEventListener("visibilitychange", onChange);
    window.removeEventListener("focus", onChange);
  };
}

const localKey = () => toDayString(localToday());
const serverKey = () => new Date().toISOString().slice(0, 10);

/** Today as midnight UTC of the reader's local date. */
export function useToday(): Date {
  const key = useSyncExternalStore(subscribe, localKey, serverKey);
  return useMemo(() => new Date(`${key}T00:00:00.000Z`), [key]);
}
