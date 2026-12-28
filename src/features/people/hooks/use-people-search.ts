"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/shared/lib/api-client";
import {
  appendPage,
  listIsCurrent,
  peopleUrl,
  SEARCH_DEBOUNCE_MS,
  type PeopleStatus,
} from "@/features/people/lib/person-picker";
import type { PeoplePage, PersonDto } from "@/features/people/types/people.types";

export type { PeopleStatus };

export interface PeopleSearch {
  people: PersonDto[];
  status: PeopleStatus;
  /** The query the shown list answers (lags the typed one while debouncing). */
  settledQuery: string;
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
  retry: () => void;
}

/**
 * Pages of `GET /api/people` for a query, debounced. The first page loads
 * at once with an empty query, so the picker shows people as it opens.
 */
export function usePeopleSearch(query: string, projectId?: string): PeopleSearch {
  const [people, setPeople] = useState<PersonDto[]>([]);
  const [status, setStatus] = useState<PeopleStatus>("loading");
  const [settledQuery, setSettledQuery] = useState(query.trim());
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Only the newest request may write: a slow answer to "pr" must not
  // replace the answer to "pri".
  const generation = useRef(0);
  const first = useRef(true);

  useEffect(() => {
    const q = query.trim();
    const run = ++generation.current;
    const delay = first.current ? 0 : SEARCH_DEBOUNCE_MS;
    first.current = false;
    const timer = window.setTimeout(() => {
      setStatus("loading");
      setLoadingMore(false);
      apiRequest<PeoplePage>(peopleUrl({ q, projectId }))
        .then((page) => {
          if (run !== generation.current) return;
          setPeople(page.items);
          setNextCursor(page.nextCursor);
          setSettledQuery(q);
          setStatus("ready");
        })
        .catch(() => {
          if (run !== generation.current) return;
          setSettledQuery(q);
          setStatus("error");
        });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [query, projectId, attempt]);

  const loadMore = useCallback(() => {
    // During the debounce the cursor still belongs to the old words; its page
    // would land under the new ones once they settle.
    if (!nextCursor || loadingMore || !listIsCurrent(status, settledQuery, query)) return;
    const run = generation.current;
    setLoadingMore(true);
    apiRequest<PeoplePage>(peopleUrl({ q: settledQuery, cursor: nextCursor, projectId }))
      .then((page) => {
        if (run !== generation.current) return;
        setPeople((current) => appendPage(current, page));
        setNextCursor(page.nextCursor);
      })
      .catch(() => {
        // The button stays, so trying again is one more press.
      })
      .finally(() => {
        if (run === generation.current) setLoadingMore(false);
      });
  }, [nextCursor, loadingMore, status, settledQuery, query, projectId]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    people,
    status,
    settledQuery,
    hasMore: nextCursor !== null,
    loadingMore,
    loadMore,
    retry,
  };
}
