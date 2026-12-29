"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SEARCH_DEBOUNCE_MS } from "@/features/people/lib/person-picker";
import {
  searchView,
  type SearchPage,
  type SearchStatus,
  type SearchView,
} from "@/shared/lib/paged-search";

export interface PagedSearch<T> extends SearchView<T> {
  /** The first page whatever is typed: it names the chosen rows. */
  firstPage: T[];
  retry: () => void;
}

const NONE: never[] = [];

interface ServerAnswer<T> {
  status: SearchStatus;
  settledQuery: string;
  page: SearchPage<T> | null;
}

/**
 * A searched list for the words typed (FILT-29). The first page comes from
 * `initial` (a page the server already rendered) or is read once `enabled`,
 * naming `selectedIds`; words typed past a capped first page are searched on
 * the server, debounced, newest answer only. `source` names the list: a new
 * one reads its first page again.
 */
export function usePagedSearch<T>(
  source: string | null,
  query: string,
  {
    enabled,
    initial,
    selectedIds,
    load,
    match,
  }: {
    enabled: boolean;
    initial?: SearchPage<T>;
    selectedIds?: readonly (string | null | undefined)[];
    load: (params: { q?: string; ids?: string[] }) => Promise<SearchPage<T>>;
    match: (items: readonly T[], query: string) => T[];
  },
): PagedSearch<T> {
  const [loaded, setLoaded] = useState<{ for: string; status: SearchStatus; page: SearchPage<T> | null } | null>(
    null,
  );
  const [server, setServer] = useState<ServerAnswer<T>>({ status: "ready", settledQuery: "", page: null });
  const [attempt, setAttempt] = useState(0);
  // Only the newest search may write: a slow answer to "pa" must not replace
  // the answer to "pay".
  const generation = useRef(0);
  // The loader is a fresh closure each render; the effects read the latest.
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);
  // Read when the first page is fetched, not a reason to fetch it again: the
  // picker keeps what it picked itself.
  const selectedKey = (selectedIds ?? []).filter(Boolean).join(",");
  const selectedAtLoad = useRef(selectedKey);
  useEffect(() => {
    selectedAtLoad.current = selectedKey;
  }, [selectedKey]);

  const wanted = !initial && enabled && source ? source : null;
  const base = initial
    ? { status: "ready" as const, page: initial }
    : loaded && loaded.for === source
      ? loaded
      : { status: "loading" as const, page: null };

  useEffect(() => {
    if (!wanted) return;
    if (loaded?.for === wanted && loaded.status !== "error") return;
    let cancelled = false;
    const ids = selectedAtLoad.current ? selectedAtLoad.current.split(",") : [];
    loadRef.current({ ids })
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
    if (!capped || !q || !source) return;
    const timer = window.setTimeout(() => {
      setServer((s) => ({ ...s, status: "loading" }));
      loadRef.current({ q })
        .then((page) => {
          if (run === generation.current) setServer({ status: "ready", settledQuery: q, page });
        })
        .catch(() => {
          if (run === generation.current) setServer({ status: "error", settledQuery: q, page: null });
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [capped, q, source, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { ...searchView(base, server, query, match), firstPage: base.page?.items ?? NONE, retry };
}
