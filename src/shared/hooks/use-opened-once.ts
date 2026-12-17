"use client";

import { useState } from "react";

/**
 * True from the first time `open` is true. A dialog whose code loads on
 * demand (PERF-16) mounts then and stays mounted, so it still animates out
 * when closed and opens at once the next time.
 */
export function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened;
}
