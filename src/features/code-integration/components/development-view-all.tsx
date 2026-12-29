"use client";

import { useRef, useState } from "react";
import {
  GitBranch,
  Loader2,
  Search,
} from "lucide-react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { EmptyState } from "@/shared/components/ui/empty-state";
import type {
  CodeLinkDto,
  CodeLinkKindDto,
  CodeLinkPageDto,
} from "@/features/code-integration/types/code-integration.types";
import { PipelinePill, StateChip } from "./code-link-chips";
import {
  KIND_PARAM,
  kindNoun,
  mergeRequestRef,
  shortDateTime,
  shortSha,
  splitLeadingKey,
} from "./code-link-format";

// "View all development" (34_code_integration BR-16; Stitch 11b): one tab per
// kind, a search, a repository filter and 10 rows a page.
//
// Paging is keyset, so there is no "page 3" to jump to — only the cursor that
// leads to the next page. Previous therefore keeps the cursors it came through
// as a stack: popping one returns to exactly the rows seen before, even if new
// commits landed in the meantime.

const PAGE_SIZE = 10;
const SEARCH_DELAY_MS = 250;
const KINDS: CodeLinkKindDto[] = ["MERGE_REQUEST", "BRANCH", "COMMIT"];
const TAB_LABEL: Record<CodeLinkKindDto, string> = {
  MERGE_REQUEST: "Merge requests",
  BRANCH: "Branches",
  COMMIT: "Commits",
};

interface Query {
  kind: CodeLinkKindDto;
  q: string;
  repository: string;
  /** The cursor of every page so far; the last is the current one. */
  cursors: (string | null)[];
}

export interface DevelopmentViewAllProps {
  issueId: string;
  issueKey: string;
  counts: Record<CodeLinkKindDto, number>;
  initialKind: CodeLinkKindDto;
  /** The first page of `initialKind`, loaded by the server. */
  initialPage: CodeLinkPageDto;
}

export function DevelopmentViewAll({
  issueId,
  issueKey,
  counts,
  initialKind,
  initialPage,
}: DevelopmentViewAllProps) {
  const [query, setQuery] = useState<Query>({
    kind: initialKind,
    q: "",
    repository: "",
    cursors: [null],
  });
  const [search, setSearch] = useState("");
  const [page, setPage] = useState<CodeLinkPageDto>(initialPage);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  // Only the latest request may land: typing fast must not let a slow early
  // answer overwrite a later one.
  const requestId = useRef(0);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The debounced search reads the query when it fires, not when it was typed,
  // so a repository picked in between is kept.
  const latest = useRef(query);

  async function load(next: Query) {
    latest.current = next;
    setQuery(next);
    const id = ++requestId.current;
    setLoading(true);
    const params = new URLSearchParams({ kind: next.kind, limit: String(PAGE_SIZE) });
    if (next.q) params.set("q", next.q);
    if (next.repository) params.set("repository", next.repository);
    const cursor = next.cursors.at(-1);
    if (cursor) params.set("cursor", cursor);
    try {
      const result = await apiRequest<CodeLinkPageDto>(
        `/api/issues/${issueId}/code-links?${params.toString()}`,
      );
      if (id !== requestId.current) return;
      setPage(result);
      setFailed(false);
    } catch {
      if (id !== requestId.current) return;
      setFailed(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  function selectKind(kind: CodeLinkKindDto) {
    if (kind === query.kind) return;
    if (searchTimer.current) clearTimeout(searchTimer.current);
    setSearch("");
    // The URL keeps the tab so Back from a link out returns to it, without a
    // server round trip for a page that is already here.
    const url = new URL(window.location.href);
    url.searchParams.set("tab", KIND_PARAM[kind]);
    window.history.replaceState(null, "", url);
    void load({ kind, q: "", repository: "", cursors: [null] });
  }

  function changeSearch(value: string) {
    setSearch(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      void load({ ...latest.current, q: value.trim(), cursors: [null] });
    }, SEARCH_DELAY_MS);
  }

  const filtered = query.q !== "" || query.repository !== "";
  const pageIndex = query.cursors.length - 1;
  const first = pageIndex * PAGE_SIZE + 1;
  const last = pageIndex * PAGE_SIZE + page.items.length;
  const noun = kindNoun(query.kind, 2);

  return (
    <>
      {/* Tabs row (Stitch 11b) */}
      <div className="flex items-center justify-between border-b border-border">
        <div role="tablist" aria-label="Development" className="flex items-center gap-7">
          {KINDS.map((kind) => {
            const active = kind === query.kind;
            return (
              <button
                key={kind}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectKind(kind)}
                className={cn(
                  "-mb-px inline-flex items-center gap-[7px] px-0.5 pb-3.5 pt-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                  active
                    ? "border-b-2 border-brand font-semibold text-accent"
                    : "border-b-2 border-transparent font-medium text-muted-foreground hover:text-foreground",
                )}
              >
                <span>{TAB_LABEL[kind]}</span>
                <span
                  className={cn(
                    "rounded-full px-[7px] py-px text-[11px] leading-[16.5px]",
                    active
                      ? "bg-accent-tint font-semibold text-accent"
                      : "bg-muted font-medium text-muted-foreground",
                  )}
                >
                  {counts[kind]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mb-2.5 flex items-center gap-3">
          <label className="relative w-60">
            <span className="sr-only">Search {noun}</span>
            <MaterialSymbol
              name={ms.search}
              size={16}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => changeSearch(event.target.value)}
              placeholder={`Search ${noun}…`}
              maxLength={200}
              className="h-[34px] w-full rounded-lg border border-border bg-background pl-8 pr-3 text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-focus"
            />
          </label>
          <label className="relative">
            <span className="sr-only">Repository</span>
            <select
              value={query.repository}
              onChange={(event) =>
                void load({ ...query, repository: event.target.value, cursors: [null] })
              }
              className="h-[34px] min-w-[178px] cursor-pointer appearance-none rounded-lg border border-border bg-background pl-3 pr-7 text-[13px] font-medium text-foreground-soft outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <option value="">All repositories</option>
              {page.repositories.map((repository) => (
                <option key={repository} value={repository}>
                  {repository}
                </option>
              ))}
            </select>
            <MaterialSymbol
              name={ms.expand_more}
              size={16}
              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
          </label>
        </div>
      </div>

      {/* Table card (Stitch 11b) */}
      <div
        role="tabpanel"
        aria-busy={loading}
        className="my-6 overflow-hidden rounded-[14px] border border-border bg-background shadow-[0_1px_2px_rgba(11,13,18,0.02)]"
      >
        {failed ? (
          <EmptyState
            tone="danger"
            compact
            title={`Couldn't load ${noun}`}
            description="Check your connection and try again."
            action={
              <button
                type="button"
                onClick={() => void load(query)}
                className="text-[13px] font-medium text-accent hover:underline"
              >
                Try again
              </button>
            }
          />
        ) : page.items.length === 0 ? (
          <EmptyRows kind={query.kind} issueKey={issueKey} filtered={filtered} />
        ) : (
          <div className={cn("transition-opacity", loading && "opacity-60")}>
            <div role="table" aria-label={TAB_LABEL[query.kind]}>
              <HeaderRow kind={query.kind} />
              <div role="rowgroup">
                {page.items.map((link) => (
                  <Row key={link.id} link={link} issueKey={issueKey} />
                ))}
              </div>
            </div>
          </div>
        )}

        {!failed && page.items.length > 0 && (
          <div className="flex h-[52px] items-center justify-between border-t border-border px-5 text-xs text-muted-foreground">
            <div>
              Showing{" "}
              <strong className="font-semibold text-foreground-soft">
                {first}–{last}
              </strong>
              {!filtered && (
                <>
                  {" "}
                  of{" "}
                  <strong className="font-semibold text-foreground-soft">
                    {counts[query.kind]}
                  </strong>
                </>
              )}{" "}
              {kindNoun(query.kind, filtered ? last : counts[query.kind])}
            </div>
            <div className="flex items-center gap-3.5">
              {loading && (
                <Loader2 className="size-3.5 animate-spin" aria-label="Loading" />
              )}
              <span className="font-medium text-foreground-soft">
                Rows: {PAGE_SIZE} / page
              </span>
              <div className="h-4 w-px bg-border" aria-hidden />
              <nav aria-label="Pages" className="flex items-center gap-1">
                <PagerButton
                  label="Previous page"
                  disabled={pageIndex === 0 || loading}
                  onClick={() =>
                    void load({ ...query, cursors: query.cursors.slice(0, -1) })
                  }
                >
                  <MaterialSymbol name={ms.chevron_left} size={16} />
                </PagerButton>
                <span
                  aria-current="page"
                  className="flex size-7 items-center justify-center rounded-md border border-brand bg-accent-tint text-xs font-semibold text-accent"
                >
                  {pageIndex + 1}
                </span>
                {page.nextCursor && (
                  <PagerButton
                    label={`Page ${pageIndex + 2}`}
                    disabled={loading}
                    onClick={() =>
                      void load({
                        ...query,
                        cursors: [...query.cursors, page.nextCursor],
                      })
                    }
                  >
                    <span className="text-xs font-medium">{pageIndex + 2}</span>
                  </PagerButton>
                )}
                <PagerButton
                  label="Next page"
                  disabled={!page.nextCursor || loading}
                  onClick={() =>
                    void load({ ...query, cursors: [...query.cursors, page.nextCursor] })
                  }
                >
                  <MaterialSymbol name={ms.chevron_right} size={16} />
                </PagerButton>
              </nav>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function PagerButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-7 items-center justify-center rounded-md border border-border bg-background text-foreground-soft hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:text-control-off disabled:hover:bg-background"
    >
      {children}
    </button>
  );
}

// Columns per kind. Commits follow Stitch 11b; merge requests and branches
// follow its brief (TITLE · REPOSITORY · AUTHOR · PIPELINE · STATE · UPDATED),
// branches without a state because a branch has none.
const COLUMNS: Record<CodeLinkKindDto, { grid: string; headers: string[] }> = {
  COMMIT: {
    grid: "grid-cols-[110px_minmax(0,1fr)_180px_140px_130px_120px_40px]",
    headers: ["Commit", "Message", "Repository", "Author", "Pipeline", "Date"],
  },
  MERGE_REQUEST: {
    grid: "grid-cols-[minmax(0,1fr)_180px_140px_130px_100px_120px_40px]",
    headers: ["Title", "Repository", "Author", "Pipeline", "State", "Updated"],
  },
  BRANCH: {
    grid: "grid-cols-[minmax(0,1fr)_180px_140px_130px_120px_40px]",
    headers: ["Branch", "Repository", "Author", "Pipeline", "Updated"],
  },
};

function HeaderRow({ kind }: { kind: CodeLinkKindDto }) {
  const { grid, headers } = COLUMNS[kind];
  return (
    <div
      role="row"
      className={cn(
        "grid h-[38px] items-center border-b border-border bg-surface-sunken px-5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground",
        grid,
      )}
    >
      {headers.map((header) => (
        <div key={header} role="columnheader" className="whitespace-nowrap">
          {header}
        </div>
      ))}
      <div role="columnheader">
        <span className="sr-only">Open</span>
      </div>
    </div>
  );
}

function Row({ link, issueKey }: { link: CodeLinkDto; issueKey: string }) {
  const { grid } = COLUMNS[link.kind];
  const where = link.kind === "MERGE_REQUEST" ? "merge request" : link.kind.toLowerCase();
  return (
    <div
      role="row"
      className={cn(
        "grid h-12 items-center border-b border-border px-5 text-[13px] last:border-b-0",
        grid,
      )}
    >
      {link.kind === "COMMIT" && (
        <div role="cell">
          <span className="rounded bg-muted px-[7px] py-[3px] font-mono text-xs font-medium text-accent">
            {shortSha(link.externalId)}
          </span>
        </div>
      )}
      <div role="cell" className="min-w-0 pr-4">
        <TitleCell link={link} issueKey={issueKey} />
      </div>
      <div
        role="cell"
        className="truncate whitespace-nowrap font-mono text-xs text-muted-foreground"
      >
        {link.repository}
      </div>
      <div role="cell" className="flex min-w-0 items-center gap-2">
        {link.authorName ? (
          <>
            <UserAvatar name={link.authorName} className="size-5 text-[10px]" />
            <span className="truncate whitespace-nowrap text-foreground-soft">
              {link.authorName}
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </div>
      <div role="cell">
        <PipelinePill status={link.pipelineStatus} />
      </div>
      {link.kind === "MERGE_REQUEST" && (
        <div role="cell">
          <StateChip state={link.state} shape="pill" />
        </div>
      )}
      <div role="cell" className="whitespace-nowrap text-xs text-muted-foreground">
        <time dateTime={link.occurredAt} suppressHydrationWarning>
          {shortDateTime(link.occurredAt)}
        </time>
      </div>
      <div role="cell" className="flex justify-end">
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          title={`View ${where} on Git host`}
          aria-label={`Open ${where} ${link.title} on the Git host`}
          className="flex items-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <MaterialSymbol name={ms.open_in_new} size={15} />
        </a>
      </div>
    </div>
  );
}

function TitleCell({ link, issueKey }: { link: CodeLinkDto; issueKey: string }) {
  if (link.kind === "BRANCH") {
    return (
      <span className="inline-block max-w-full truncate rounded bg-accent-tint px-1.5 py-0.5 align-middle font-mono text-xs text-accent">
        {link.title}
      </span>
    );
  }
  const split = splitLeadingKey(link.title, issueKey);
  return (
    <div className="truncate whitespace-nowrap font-medium text-foreground">
      {link.kind === "MERGE_REQUEST" && (
        <span className="mr-1 font-mono text-xs font-medium text-muted-foreground">
          {mergeRequestRef(link)}
        </span>
      )}
      {split ? (
        <>
          <span className="mr-1 font-mono text-xs font-medium text-muted-foreground">
            {split.key}
          </span>
          <span>{split.rest}</span>
        </>
      ) : (
        <span>{link.title}</span>
      )}
    </div>
  );
}

function EmptyRows({
  kind,
  issueKey,
  filtered,
}: {
  kind: CodeLinkKindDto;
  issueKey: string;
  filtered: boolean;
}) {
  const noun = kindNoun(kind, 2);
  if (filtered) {
    return (
      <EmptyState
        compact
        icon={<Search className="size-5" aria-hidden />}
        title={`No ${noun} match`}
        description="Try another search or repository."
      />
    );
  }
  // The convention again: an empty tab is where somebody learns how to fill it.
  const where =
    kind === "BRANCH"
      ? "a branch name"
      : kind === "COMMIT"
        ? "a commit message"
        : "a merge request title";
  return (
    <EmptyState
      compact
      icon={<GitBranch className="size-5" aria-hidden />}
      title={`No ${noun} linked yet`}
      description={`Put ${issueKey} in ${where} and it will appear here automatically.`}
    />
  );
}
