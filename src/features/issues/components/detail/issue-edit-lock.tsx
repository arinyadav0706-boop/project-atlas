"use client";

import { createContext, useCallback, useContext, useMemo, useState, useTransition } from "react";
import { useIssueRefresh } from "@/features/issues/components/detail/issue-refresh";
import { toast } from "@/shared/lib/toast";

// One edit at a time per issue, held until the page or drawer has re-rendered with the
// new version. Every edit on the page and drawer is version-checked
// (ADR-0011) against `issue.version` from the last render; without the lock a
// second edit made before the refresh lands would carry the old version and
// be refused as "changed by someone else", for the person's own change.

interface EditLock {
  /** True while a write or the refresh after it is in flight. */
  locked: boolean;
  /** Runs one write, then refreshes. False if it failed (already toasted). */
  run: (write: () => Promise<unknown>, failure: string) => Promise<boolean>;
}

const LockContext = createContext<EditLock | null>(null);

function useLockState(): EditLock {
  const refresh = useIssueRefresh();
  const [writing, setWriting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const locked = writing || refreshing;

  const run = useCallback(
    async (write: () => Promise<unknown>, failure: string) => {
      setWriting(true);
      try {
        await write();
        // In a transition, so `refreshing` stays true until the new render,
        // and with it the new version, has committed.
        startRefresh(async () => {
          await refresh();
        });
        return true;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : failure);
        return false;
      } finally {
        setWriting(false);
      }
    },
    [refresh],
  );

  return useMemo(() => ({ locked, run }), [locked, run]);
}

export function IssueEditLockProvider({ children }: { children: React.ReactNode }) {
  const lock = useLockState();
  return <LockContext.Provider value={lock}>{children}</LockContext.Provider>;
}

/** The issue's shared lock, or this component's own when nothing provides one. */
export function useIssueEdit(): EditLock {
  const own = useLockState();
  return useContext(LockContext) ?? own;
}
