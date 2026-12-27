"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  directoryUrl,
  readDirectoryUrl,
  sameQuery,
  type DirectoryLayout,
  type DirectoryQuery,
} from "@/features/projects/lib/project-directory-query";
import type {
  ProjectDirectoryItemDto,
  ProjectDirectoryPageDto,
} from "@/features/projects/types/project-directory.types";
import type { ProjectStatusDto } from "@/features/projects/types/project.types";
import {
  PROJECT_PAGE_SIZE,
  STARRED_CARDS,
} from "@/features/projects/types/project-directory.types";
import { apiRequest } from "@/shared/lib/api-client";
import { toast } from "@/shared/lib/toast";

const TYPING_PAUSE_MS = 250;

export interface ProjectDirectoryInitial {
  query: DirectoryQuery;
  layout: DirectoryLayout;
  page: ProjectDirectoryPageDto;
  starred: ProjectDirectoryItemDto[];
}

// Next.js shows a page it kept when somebody goes Back. The object is then one
// we have used before, and its stars and order are out of date.
const used = new WeakSet<ProjectDirectoryInitial>();

function fetchPage(query: DirectoryQuery, cursor: string | undefined, take: number) {
  const params = new URLSearchParams({ status: query.status, take: String(take) });
  if (query.q) params.set("q", query.q);
  if (query.starredOnly) params.set("starred", "true");
  if (cursor) params.set("cursor", cursor);
  return apiRequest<ProjectDirectoryPageDto>(`/api/projects?${params}`);
}

const fetchStarred = () =>
  fetchPage({ status: "ACTIVE", q: "", starredOnly: true }, undefined, STARRED_CARDS);

/** The Projects page's data: which projects, which page of them, and changes to them. */
export function useProjectDirectory(initial: ProjectDirectoryInitial) {
  const [query, setQuery] = useState(initial.query);
  // What the filter field says. `query.q` follows when the typing stops.
  const [text, setText] = useState(initial.query.q);
  const [layout, setLayout] = useState(initial.layout);
  const [page, setPage] = useState(initial.page);
  const [starred, setStarred] = useState(initial.starred);
  const [pageSize, setPageSize] = useState<number>(PROJECT_PAGE_SIZE);
  // The cursor each page after the first was opened with, so Previous and the
  // pages already seen need no lookup (as on /issues).
  const [cursors, setCursors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  // What we last wrote in the address bar. Anything else there came from a link.
  const address = useRef({ query: initial.query, layout: initial.layout });
  const writeAddress = useCallback(
    (next: { query: DirectoryQuery; layout: DirectoryLayout }) => {
      address.current = next;
      // Not a new history entry: Back should leave the page, not undo typing.
      window.history.replaceState(null, "", directoryUrl(next.query, next.layout));
    },
    [],
  );

  // Stars being saved. Shown at once and saved one at a time per project, so
  // clicking twice quickly ends on the second click.
  const wanted = useRef(new Map<string, boolean>());

  // A slow answer must not replace a later one.
  const latestRequest = useRef(0);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(
    async (
      next: { query: DirectoryQuery; cursors: string[]; pageSize: number },
      { quiet = false } = {},
    ) => {
      // Not for a quiet refresh: it must not swallow what is being typed.
      if (!quiet) clearTimeout(typing.current);
      const request = ++latestRequest.current;
      writeAddress({ query: next.query, layout: address.current.layout });
      setQuery(next.query);
      setCursors(next.cursors);
      setPageSize(next.pageSize);
      if (!quiet) setLoading(true);
      try {
        let opened = next.cursors;
        let result = await fetchPage(next.query, opened.at(-1), next.pageSize);
        // The last project on this page was archived: step back to one with rows.
        while (result.items.length === 0 && opened.length > 0) {
          opened = opened.slice(0, -1);
          result = await fetchPage(next.query, opened.at(-1), next.pageSize);
        }
        if (request !== latestRequest.current) return;
        setCursors(opened);
        // A star still being saved may be newer than this answer.
        const items = result.items.map((item) => ({
          ...item,
          starred: wanted.current.get(item.id) ?? item.starred,
        }));
        setPage({ ...result, items });
        setFailed(false);
      } catch {
        if (request === latestRequest.current) setFailed(true);
      } finally {
        if (request === latestRequest.current) setLoading(false);
      }
    },
    [writeAddress],
  );

  const latestStarred = useRef(0);
  const refreshStarred = useCallback(async () => {
    const request = ++latestStarred.current;
    try {
      const result = await fetchStarred();
      // Out of date already: a later refresh is on its way, or will follow the
      // star that is being saved.
      if (request !== latestStarred.current || wanted.current.size > 0) return;
      setStarred(result.items);
      setPage((current) => ({ ...current, counts: result.counts }));
    } catch {
      // The cards keep what they show; the list reports its own problems.
    }
  }, []);

  // Also runs when a link to this page is used while it is open, such as the
  // sidebar's: Next.js then changes the address and leaves the component alone.
  const searchParams = useSearchParams();
  // `initial` is checked for staleness once. Our own writes to the address
  // change `searchParams` too; were each run to ask again, every reload would
  // write the address and start the next one, without end.
  const checked = useRef<ProjectDirectoryInitial | null>(null);
  useEffect(() => {
    const url = readDirectoryUrl(new URLSearchParams(window.location.search));
    const same = sameQuery(url.query, address.current.query);
    const restored = checked.current !== initial && used.has(initial);
    checked.current = initial;
    used.add(initial);
    if (url.layout !== address.current.layout) setLayout(url.layout);
    if (!same) setText(url.query.q);
    address.current = url;
    if (!same || restored) {
      void load(
        { query: url.query, cursors: [], pageSize: PROJECT_PAGE_SIZE },
        { quiet: same },
      );
      void refreshStarred();
    }
  }, [initial, searchParams, load, refreshStarred]);

  useEffect(() => () => clearTimeout(typing.current), []);

  /** Changes the question, which always starts again from its first page. */
  function show(change: Partial<DirectoryQuery>) {
    if (change.q !== undefined) setText(change.q);
    void load({ query: { ...query, q: text.trim(), ...change }, cursors: [], pageSize });
  }

  function type(value: string) {
    setText(value);
    clearTimeout(typing.current);
    const q = value.trim();
    if (q === query.q) return;
    typing.current = setTimeout(
      () => void load({ query: { ...query, q }, cursors: [], pageSize }),
      TYPING_PAUSE_MS,
    );
  }

  function goToPage(number: number) {
    const opened =
      number <= cursors.length + 1
        ? cursors.slice(0, number - 1)
        : page.nextCursor
          ? [...cursors, page.nextCursor]
          : cursors;
    void load({ query, cursors: opened, pageSize });
  }

  function changeLayout(next: DirectoryLayout) {
    writeAddress({ query: address.current.query, layout: next });
    setLayout(next);
  }

  const reload = () => void load({ query, cursors, pageSize });

  function showStar(project: ProjectDirectoryItemDto, on: boolean) {
    const starredProject = { ...project, starred: on };
    setPage((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.id === project.id ? { ...item, starred: on } : item,
      ),
    }));
    setStarred((current) => {
      const others = current.filter((item) => item.id !== project.id);
      if (!on || project.status === "ARCHIVED") return others;
      return [...others, starredProject].slice(0, STARRED_CARDS);
    });
  }

  async function toggleStar(project: ProjectDirectoryItemDto) {
    const on = !project.starred;
    const alreadySaving = wanted.current.has(project.id);
    wanted.current.set(project.id, on);
    showStar(project, on);
    if (alreadySaving) return;

    let saved = !on;
    try {
      while (saved !== wanted.current.get(project.id)) {
        const value = wanted.current.get(project.id)!;
        await apiRequest(`/api/projects/${project.id}/star`, {
          method: value ? "POST" : "DELETE",
        });
        saved = value;
      }
    } catch (error) {
      showStar(project, saved);
      toast.error(error instanceof Error ? error.message : "Couldn't update the star.");
    } finally {
      wanted.current.delete(project.id);
    }
    // Which four cards, in what order, and the totals are the server's to say.
    await refreshStarred();
  }

  // Read when the toast's Undo is clicked, which can be several searches later.
  const current = useRef({ query, cursors, pageSize });
  useEffect(() => {
    current.current = { query, cursors, pageSize };
  }, [query, cursors, pageSize]);

  async function saveStatus(project: ProjectDirectoryItemDto, status: ProjectStatusDto) {
    await apiRequest(`/api/projects/${project.id}`, {
      method: "PATCH",
      body: { status },
    });
    await Promise.all([load(current.current, { quiet: true }), refreshStarred()]);
  }

  async function setStatus(project: ProjectDirectoryItemDto, status: ProjectStatusDto) {
    const archiving = status === "ARCHIVED";
    try {
      await saveStatus(project, status);
      toast.success(archiving ? `${project.name} archived` : `${project.name} restored`, {
        description: archiving ? "It can be read, but not changed." : undefined,
        action: {
          label: "Undo",
          onClick: () =>
            void saveStatus(project, project.status).catch(() =>
              toast.error("Could not undo."),
            ),
        },
      });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't update the project.",
      );
    }
  }

  return {
    query,
    text,
    type,
    layout,
    setLayout: changeLayout,
    page,
    starred,
    pageNumber: cursors.length + 1,
    pageSize,
    loading,
    failed,
    show,
    goToPage,
    setPageSize: (size: number) => void load({ query, cursors: [], pageSize: size }),
    reload,
    toggleStar,
    setStatus,
  };
}
