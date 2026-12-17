"use client";

import { useRef, useState } from "react";
import { toast } from "@/shared/lib/toast";

// Numbered pages over a keyset list (ADR-0083: lists never use OFFSET). Each
// page's cursor is remembered once seen, so going back is one read; a jump
// ahead past what has been seen walks forward a page at a time (UI-77).

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

export function useCursorPages<P extends CursorPage<unknown>>({
  initial,
  initialSize,
  load,
}: {
  initial: P;
  initialSize: number;
  load: (cursor: string | undefined, size: number) => Promise<P>;
}) {
  const [data, setData] = useState(initial);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(initialSize);
  const [busy, setBusy] = useState(false);
  // cursors[i] opens page i + 1; page 1 has none.
  const cursors = useRef<(string | undefined)[]>([undefined, initial.nextCursor ?? undefined]);

  async function run(target: number, pageSize: number) {
    setBusy(true);
    try {
      let at = Math.min(target, cursors.current.length);
      while (at > 1 && cursors.current[at - 1] === undefined) at -= 1;
      let next = await load(cursors.current[at - 1], pageSize);
      cursors.current[at] = next.nextCursor ?? undefined;
      while (at < target && next.nextCursor) {
        next = await load(next.nextCursor, pageSize);
        at += 1;
        cursors.current[at] = next.nextCursor ?? undefined;
      }
      setData(next);
      setPage(at);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the page.");
    } finally {
      setBusy(false);
    }
  }

  return {
    data,
    page,
    size,
    busy,
    goTo: (target: number) => void run(target, size),
    resize: (next: number) => {
      cursors.current = [undefined];
      setSize(next);
      void run(1, next);
    },
  };
}
