"use client";

import { Suspense, lazy, useEffect } from "react";
import { preload, preloadWhenIdle } from "@/shared/lib/preload";
import type { PersonPickerProps } from "./person-picker";
import { PeopleSkeleton } from "./people-skeleton";

// The picker opens inside dialogs and popovers that are closed when their page
// loads, so its code loads apart (PERF-16, ADR-0101 §2): when the page is idle,
// or the moment a caller warms it from its trigger.
const loadPicker = () => import("./person-picker");
const PersonPicker = lazy(() => loadPicker().then((m) => ({ default: m.PersonPicker })));

/** Starts loading the picker; call from a trigger's hover or focus. */
export function warmPersonPicker() {
  preload(loadPicker).catch(() => {
    // Rendering the picker retries the import.
  });
}

/** Mount on the page that owns the trigger, so the picker is there before it's wanted. */
export function usePreloadPersonPicker() {
  useEffect(() => preloadWhenIdle(loadPicker), []);
}

export function LazyPersonPicker(props: PersonPickerProps) {
  return (
    <Suspense
      fallback={
        <div className={props.className}>
          <div className="h-10 rounded-[20px] border border-[#E3E5E9] dark:border-border" />
          <div className="mt-2 rounded-[18px] border border-[#E8EAED] dark:border-border">
            <PeopleSkeleton />
          </div>
        </div>
      }
    >
      <PersonPicker {...props} />
    </Suspense>
  );
}
