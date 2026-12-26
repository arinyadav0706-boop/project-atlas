"use client";

import { useEffect } from "react";
import type { MyDayDto } from "@/features/my-day/types/my-day.types";

// Every add or remove made outside the panel (a My work row, the issue page)
// announces the server's new day, so the panel and the other buttons show it
// without a reload (40_my_day UI).
const MY_DAY_CHANGED = "eagles:my-day-changed";

export function announceMyDay(day: MyDayDto): void {
  window.dispatchEvent(new CustomEvent<MyDayDto>(MY_DAY_CHANGED, { detail: day }));
}

export function useMyDayChanged(onChange: (day: MyDayDto) => void): void {
  useEffect(() => {
    const listener = (event: Event) => onChange((event as CustomEvent<MyDayDto>).detail);
    window.addEventListener(MY_DAY_CHANGED, listener);
    return () => window.removeEventListener(MY_DAY_CHANGED, listener);
  }, [onChange]);
}
