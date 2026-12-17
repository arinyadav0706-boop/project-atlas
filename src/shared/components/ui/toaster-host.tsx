"use client";

import { Suspense, lazy, useEffect, useSyncExternalStore } from "react";
import { preloadWhenIdle } from "@/shared/lib/preload";
import { isToasterWanted, requestToaster, subscribeToaster } from "@/shared/lib/toaster-host";

// Mounts the Toaster when the page is idle or the first toast is asked for
// (PERF-16; see shared/lib/toaster-host.ts).
const Toaster = lazy(() => import("./toaster").then((m) => ({ default: m.Toaster })));

const wantToaster = async () => {
  requestToaster();
};

export function ToasterHost() {
  const wanted = useSyncExternalStore(subscribeToaster, isToasterWanted, () => false);
  useEffect(() => preloadWhenIdle(wantToaster), []);
  if (!wanted) return null;
  return (
    <Suspense fallback={null}>
      <Toaster />
    </Suspense>
  );
}
