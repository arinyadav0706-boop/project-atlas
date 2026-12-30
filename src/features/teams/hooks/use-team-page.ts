"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/shared/lib/api-client";
import { SEARCH_DEBOUNCE_MS } from "@/features/people/lib/person-picker";
import { teamsUrl, type TeamPageParams } from "@/features/teams/lib/team-search";
import type { TeamPageDto } from "@/features/teams/types/team.types";

export interface TeamPage {
  /** The newest answer; it answers older words while `stale`. */
  data: TeamPageDto;
  stale: boolean;
  failed: boolean;
  retry: () => void;
}

/**
 * Admin Teams' page for these words, page and collapsed teams (20_teams
 * BR-12). The server rendered the first; every other is read from
 * GET /admin/teams, words typed debounced, newest answer only. A new
 * `reload` reads the same page again after a change.
 */
export function useTeamPage(initial: TeamPageDto, params: TeamPageParams, reload: number): TeamPage {
  const url = teamsUrl(params);
  const key = `${url}#${reload}`;
  const q = params.q?.trim() ?? "";
  const [answer, setAnswer] = useState({ key, data: initial });
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Only the newest read may write: a slow page 2 must not replace page 3.
  const generation = useRef(0);
  const lastQuery = useRef(q);

  useEffect(() => {
    const run = ++generation.current;
    if (answer.key === key && attempt === 0) return;
    // Typing waits for a pause; a page or a chevron reads at once.
    const delay = q !== lastQuery.current ? SEARCH_DEBOUNCE_MS : 0;
    const timer = window.setTimeout(() => {
      lastQuery.current = q;
      apiRequest<TeamPageDto>(url)
        .then((data) => {
          if (run === generation.current) setAnswer({ key, data });
        })
        .catch(() => {
          if (run === generation.current) setFailedKey(key);
        });
    }, delay);
    return () => window.clearTimeout(timer);
    // `answer` is what this writes; `attempt` is Try again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { data: answer.data, stale: answer.key !== key, failed: failedKey === key, retry };
}
