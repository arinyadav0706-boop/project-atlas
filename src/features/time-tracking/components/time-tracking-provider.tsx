"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { useIssueRefresh } from "@/features/issues/components/detail/issue-refresh";
import type {
  TimeSummaryDto,
  WorkLogDto,
  WorkLogPageDto,
} from "@/features/time-tracking/types/time-tracking.types";
import type {
  CreateWorkLogInput,
  UpdateWorkLogInput,
} from "@/features/time-tracking/validation/work-log.schemas";

// The server's ceiling for one request (MAX_WORKLOG_PAGE_SIZE); a larger window
// is read in several requests.
const MAX_TAKE = 100;

export interface TimeTrackingState {
  issueId: string;
  summary: TimeSummaryDto;
  // Same aggregate as `summary.loggedMinutes`, so count and total agree.
  totalCount: number;
  canLog: boolean;
  canSetEstimate: boolean;
  // Newest-first, always contiguous from the newest log: a page is a slice of it.
  logs: WorkLogDto[];
  hasMore: boolean;
  loading: boolean;
  // Make sure the first `count` logs are held; false if a request failed.
  ensureLoaded: (count: number) => Promise<boolean>;
  logTime: (input: CreateWorkLogInput) => Promise<boolean>;
  editLog: (
    log: WorkLogDto,
    input: Omit<UpdateWorkLogInput, "expectedVersion">,
  ) => Promise<boolean>;
  deleteLog: (log: WorkLogDto) => Promise<boolean>;
  saveEstimate: (estimateMinutes: number | null) => Promise<boolean>;
  // The sidebar's "+ Log time" asks; the Time tab answers when it is mounted.
  logFormFocusRequested: boolean;
  requestLogFormFocus: () => void;
  clearLogFormFocusRequest: () => void;
}

const TimeTrackingContext = createContext<TimeTrackingState | null>(null);

export function useTimeTracking(): TimeTrackingState {
  const state = useContext(TimeTrackingContext);
  if (!state) throw new Error("useTimeTracking needs a <TimeTrackingProvider> above it.");
  return state;
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

// One client state for an issue's time tracking (19_time_tracking.md), shared by
// the sidebar card (Stitch 11) and the Time tab (Stitch 10c), so logging in the
// tab updates the card. Seeded with the page's server-loaded WorkLogService.list.
export function TimeTrackingProvider({
  issueId,
  initial,
  children,
}: {
  issueId: string;
  initial: WorkLogPageDto;
  children: ReactNode;
}) {
  const [summary, setSummary] = useState<TimeSummaryDto>(initial.summary);
  // Logged time and the estimate show outside this provider too: Activity, the
  // subtask roll-up, the header's progress. A write re-reads the issue (I-3).
  const refreshIssue = useIssueRefresh();
  const [totalCount, setTotalCount] = useState(initial.totalCount);
  const [logs, setLogs] = useState<WorkLogDto[]>(initial.items);
  const [cursor, setCursor] = useState<string | null>(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [logFormFocusRequested, setFocusRequested] = useState(false);

  // Async loops read the latest buffer from refs, not from a stale closure.
  const logsRef = useRef(logs);
  const cursorRef = useRef(cursor);
  // Bumped by every refresh, so a slower, older response can't overwrite it.
  const generation = useRef(0);
  // The refresh in flight, if any. Paging waits for it: a page fetched from
  // the cursor a refresh is about to replace would be appended to the fresh
  // list and repeat rows.
  const refreshing = useRef<Promise<void> | null>(null);

  const commit = useCallback((next: WorkLogDto[], nextCursor: string | null) => {
    logsRef.current = next;
    cursorRef.current = nextCursor;
    setLogs(next);
    setCursor(nextCursor);
  }, []);

  const fetchPage = useCallback(
    (from: string | null, take: number) => {
      const query = new URLSearchParams({
        take: String(Math.min(MAX_TAKE, Math.max(1, take))),
      });
      if (from) query.set("cursor", from);
      return apiRequest<WorkLogPageDto>(
        `/api/issues/${issueId}/worklogs?${query.toString()}`,
      );
    },
    [issueId],
  );

  const ensureLoaded = useCallback(
    async (count: number) => {
      if (refreshing.current) await refreshing.current;
      if (logsRef.current.length >= count || !cursorRef.current) return true;
      const gen = generation.current;
      setLoading(true);
      try {
        while (logsRef.current.length < count && cursorRef.current) {
          const page = await fetchPage(cursorRef.current, count - logsRef.current.length);
          if (gen !== generation.current) return true;
          commit([...logsRef.current, ...page.items], page.nextCursor);
          setSummary(page.summary);
          setTotalCount(page.totalCount);
        }
        return true;
      } catch (error) {
        toast.error(message(error, "Couldn't load more logs."));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [commit, fetchPage],
  );

  // After a write, re-read from the newest log as far as was already held, so
  // the page being looked at stays filled and the totals are the server's.
  const reread = useCallback(async () => {
    const gen = ++generation.current;
    const want = Math.max(1, logsRef.current.length);
    try {
      let next: WorkLogDto[] = [];
      let nextCursor: string | null = null;
      do {
        const page = await fetchPage(nextCursor, want - next.length);
        if (gen !== generation.current) return;
        next = [...next, ...page.items];
        nextCursor = page.nextCursor;
        setSummary(page.summary);
        setTotalCount(page.totalCount);
      } while (next.length < want && nextCursor);
      commit(next, nextCursor);
    } catch {
      // The write itself succeeded; the next action re-reads.
    }
  }, [commit, fetchPage]);

  const refresh = useCallback(() => {
    const run = reread();
    refreshing.current = run;
    void run.finally(() => {
      if (refreshing.current === run) refreshing.current = null;
    });
    return run;
  }, [reread]);

  const logTime = useCallback(
    async (input: CreateWorkLogInput) => {
      try {
        await apiRequest(`/api/issues/${issueId}/worklogs`, {
          method: "POST",
          body: input,
        });
        await refresh();
        void refreshIssue();
        return true;
      } catch (error) {
        toast.error(message(error, "Couldn't log time."));
        return false;
      }
    },
    [issueId, refresh, refreshIssue],
  );

  const editLog = useCallback(
    async (log: WorkLogDto, input: Omit<UpdateWorkLogInput, "expectedVersion">) => {
      try {
        // OCC (ADR-0011): a log changed elsewhere since it was read comes back 409.
        await apiRequest(`/api/worklogs/${log.id}`, {
          method: "PATCH",
          body: { ...input, expectedVersion: log.version },
        });
        await refresh();
        void refreshIssue();
        return true;
      } catch (error) {
        toast.error(message(error, "Couldn't save the edit."));
        return false;
      }
    },
    [refresh, refreshIssue],
  );

  const deleteLog = useCallback(
    async (log: WorkLogDto) => {
      try {
        // A lead removing someone else's log: the server notifies the author (BR-4).
        await apiRequest(`/api/worklogs/${log.id}`, { method: "DELETE" });
        await refresh();
        void refreshIssue();
        return true;
      } catch (error) {
        toast.error(message(error, "Couldn't delete the log."));
        return false;
      }
    },
    [refresh, refreshIssue],
  );

  const saveEstimate = useCallback(
    async (estimateMinutes: number | null) => {
      try {
        const next = await apiRequest<TimeSummaryDto>(`/api/issues/${issueId}/estimate`, {
          method: "PUT",
          body: { estimateMinutes },
        });
        setSummary(next);
        void refreshIssue();
        return true;
      } catch (error) {
        toast.error(message(error, "Couldn't save the estimate."));
        return false;
      }
    },
    [issueId, refreshIssue],
  );

  const requestLogFormFocus = useCallback(() => setFocusRequested(true), []);
  const clearLogFormFocusRequest = useCallback(() => setFocusRequested(false), []);

  const value = useMemo<TimeTrackingState>(
    () => ({
      issueId,
      summary,
      totalCount,
      canLog: initial.canLog,
      canSetEstimate: initial.canSetEstimate,
      logs,
      hasMore: cursor !== null,
      loading,
      ensureLoaded,
      logTime,
      editLog,
      deleteLog,
      saveEstimate,
      logFormFocusRequested,
      requestLogFormFocus,
      clearLogFormFocusRequest,
    }),
    [
      issueId,
      summary,
      totalCount,
      initial.canLog,
      initial.canSetEstimate,
      logs,
      cursor,
      loading,
      ensureLoaded,
      logTime,
      editLog,
      deleteLog,
      saveEstimate,
      logFormFocusRequested,
      requestLogFormFocus,
      clearLogFormFocusRequest,
    ],
  );

  return (
    <TimeTrackingContext.Provider value={value}>{children}</TimeTrackingContext.Provider>
  );
}
