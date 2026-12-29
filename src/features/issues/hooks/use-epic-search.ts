"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/shared/lib/api-client";
import { SEARCH_DEBOUNCE_MS } from "@/features/people/lib/person-picker";
import {
  epicSearchView,
  epicsUrl,
  type EpicSearchStatus,
  type EpicSearchView,
} from "@/features/issues/lib/epic-search";
import type { EpicListDto, EpicSummaryDto } from "@/features/issues/types/issue.types";

export interface EpicSearch extends EpicSearchView {
  /** The first page whatever is typed: it names the chosen epic. */
  firstPage: EpicSummaryDto[];
  retry: () => void;
}

interface ServerAnswer {
  status: EpicSearchStatus;
  settledQuery: string;
  page: EpicListDto | null;
}

const NO_ANSWER: ServerAnswer = { status: "ready", settledQuery: "", page: null };
const NO_EPICS: EpicSummaryDto[] = [];

/**
 * A project's epics for the words typed (PERF-30). The first page comes from
 * `initial` (a page the server already rendered) or is read once `enabled`,
 * naming `selectedIds`; words typed past a capped first page are searched on
 * the server, debounced, newest answer only.
 */
export function useEpicSearch(
  projectId: string | null,
  query: string,
  {
    enabled,
    initial,
    selectedIds,
  }: {
    enabled: boolean;
    initial?: EpicListDto;
    selectedIds?: readonly (string | null | undefined)[];
  },
): EpicSearch {
  const [loaded, setLoaded] = useState<{ for: string; status: EpicSearchStatus; page: EpicListDto | null } | null>(
    null,
  );
  const [server, setServer] = useState<ServerAnswer>(NO_ANSWER);
  const [attempt, setAttempt] = useState(0);
  // Only the newest search may write: a slow answer to "pa" must not replace
  // the answer to "pay".
  const generation = useRef(0);
  // Read when the first page is fetched, not a reason to fetch it again: the
  // picker keeps what it picked itself.
  const selectedKey = (selectedIds ?? []).filter(Boolean).join(",");
  const selectedAtLoad = useRef(selectedKey);
  useEffect(() => {
    selectedAtLoad.current = selectedKey;
  }, [selectedKey]);

  const wanted = !initial && enabled && projectId ? projectId : null;
  const base = initial
    ? { status: "ready" as const, page: initial }
    : loaded && loaded.for === projectId
      ? loaded
      : { status: "loading" as const, page: null };

  useEffect(() => {
    if (!wanted) return;
    if (loaded?.for === wanted && loaded.status !== "error") return;
    let cancelled = false;
    apiRequest<EpicListDto>(epicsUrl(wanted, { ids: selectedAtLoad.current.split(",") }))
      .then((page) => {
        if (!cancelled) setLoaded({ for: wanted, status: "ready", page });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ for: wanted, status: "error", page: null });
      });
    return () => {
      cancelled = true;
    };
    // `loaded` is what this writes; `attempt` is Try again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, attempt]);

  const capped = base.status === "ready" && !!base.page?.hasMore;
  const q = query.trim();

  useEffect(() => {
    const run = ++generation.current;
    if (!capped || !q || !projectId) return;
    const timer = window.setTimeout(() => {
      setServer((s) => ({ ...s, status: "loading" }));
      apiRequest<EpicListDto>(epicsUrl(projectId, { q }))
        .then((page) => {
          if (run === generation.current) setServer({ status: "ready", settledQuery: q, page });
        })
        .catch(() => {
          if (run === generation.current) setServer({ status: "error", settledQuery: q, page: null });
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [capped, q, projectId, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { ...epicSearchView(base, server, query), firstPage: base.page?.epics ?? NO_EPICS, retry };
}
