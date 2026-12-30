"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/shared/lib/api-client";
import { SEARCH_DEBOUNCE_MS } from "@/features/people/lib/person-picker";
import { linkCandidatesUrl, type LinkSearchStatus } from "@/features/dependencies/lib/link-picker";
import { LINK_SEARCH_MIN_CHARS } from "@/features/dependencies/validation/dependency.schemas";
import type { LinkCandidateDto, LinkCandidatesDto } from "@/features/dependencies/types/dependency.types";

export interface LinkCandidates {
  items: LinkCandidateDto[];
  status: LinkSearchStatus;
  /** The words the shown list answers; lags the typed ones while a search waits. */
  settledQuery: string;
  hasMore: boolean;
  retry: () => void;
}

interface Answer {
  status: LinkSearchStatus;
  settledQuery: string;
  page: LinkCandidatesDto | null;
}

const NOTHING: LinkCandidateDto[] = [];

/**
 * The link row's search (27_dependencies BR-14): `GET …/links/candidates` for
 * the words typed, debounced, newest answer only. Under two characters it asks
 * nothing and answers at once with an empty list.
 */
export function useLinkCandidates(issueId: string, query: string): LinkCandidates {
  const q = query.trim();
  const [answer, setAnswer] = useState<Answer>({ status: "ready", settledQuery: "", page: null });
  const [attempt, setAttempt] = useState(0);
  // Only the newest request may write: a slow answer to "aut" must not replace
  // the answer to "auth".
  const generation = useRef(0);
  const asks = q.length >= LINK_SEARCH_MIN_CHARS;

  useEffect(() => {
    const run = ++generation.current;
    if (!asks) return;
    const timer = window.setTimeout(() => {
      setAnswer((a) => ({ ...a, status: "loading" }));
      apiRequest<LinkCandidatesDto>(linkCandidatesUrl(issueId, q))
        .then((page) => {
          if (run === generation.current) setAnswer({ status: "ready", settledQuery: q, page });
        })
        .catch(() => {
          if (run === generation.current) setAnswer({ status: "error", settledQuery: q, page: null });
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [issueId, q, asks, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  if (!asks) return { items: NOTHING, status: "ready", settledQuery: q, hasMore: false, retry };
  return {
    items: answer.page?.items ?? NOTHING,
    status: answer.status,
    settledQuery: answer.settledQuery,
    hasMore: answer.page?.hasMore ?? false,
    retry,
  };
}
