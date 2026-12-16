"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { openCreateIssue } from "@/features/issues/lib/open-create-issue";
import {
  ActionRow,
  IssuePreview,
  IssueRow,
  Kbd,
  PersonRow,
  ProjectRow,
  ProjectTile,
  SimplePreview,
  type PaletteAction,
} from "@/features/search/components/palette-parts";
import type {
  SearchIssueResult,
  SearchPersonResult,
  SearchProjectResult,
  SearchRecentItem,
  SearchRecentResponseDto,
  SearchResponseDto,
} from "@/features/search/types/search.types";

// Global command palette, Stitch 03 / 03b / 03c (12_search.md, ADR-0021 §4,
// ADR-0077). Hand-rolled — no palette dependency. ⌘K / Ctrl-K or the top-bar
// pill opens it; the query is debounced; Tab cycles the scope chips; the
// preview reads the result row itself, so browsing records nothing (BR-8).
const DEBOUNCE_MS = 180;
const MIN_QUERY = 2;
const CAP = 100;

type Scope = "all" | "issues" | "projects" | "people" | "actions";
const SCOPES: { scope: Scope; label: string }[] = [
  { scope: "all", label: "All" },
  { scope: "issues", label: "Issues" },
  { scope: "projects", label: "Projects" },
  { scope: "people", label: "People" },
  { scope: "actions", label: "Actions" },
];

type Row =
  | { kind: "issue"; id: string; issue: SearchIssueResult }
  | { kind: "project"; id: string; project: SearchProjectResult }
  | { kind: "person"; id: string; person: SearchPersonResult }
  | { kind: "action"; id: string; action: PaletteAction };

interface Group {
  label: string;
  rows: Row[];
}

function countLabel(n: number): string {
  return n >= CAP ? "99+" : String(n);
}

function hrefOf(row: Row): string | undefined {
  switch (row.kind) {
    case "issue":
      return row.issue.href;
    case "project":
      return row.project.href;
    case "person":
      return row.person.href;
    case "action":
      return row.action.href;
  }
}

export function SearchPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResponseDto | null>(null);
  const [recent, setRecent] = useState<SearchRecentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [scope, setScope] = useState<Scope>("all");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Only the newest request may write results (last-write-wins).
  const seq = useRef(0);
  const listboxId = useId();

  const openPalette = useCallback(() => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setResults(null);
    setScope("all");
    setActive(0);
    // Back to where the person was, after the overlay unmounts.
    const target = returnFocus.current;
    requestAnimationFrame(() => target?.focus());
  }, []);

  // ⌘K / Ctrl-K toggles the palette from anywhere.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        if (open) close();
        else openPalette();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, close, openPalette]);

  // On open: focus the input and load Recent for the empty query (BR-10).
  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => inputRef.current?.focus());
    let live = true;
    apiRequest<SearchRecentResponseDto>("/api/search/recent")
      .then((data) => {
        if (live) setRecent(data.items);
      })
      .catch(() => {
        // Recent is a convenience; the actions still show without it.
      });
    return () => {
      live = false;
    };
  }, [open]);

  const q = query.trim();
  const searching = q.length >= MIN_QUERY;

  // Debounced search. Under two characters there is no round-trip (BR-5).
  useEffect(() => {
    if (!searching) {
      seq.current++;
      return;
    }
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await apiRequest<SearchResponseDto>(`/api/search?q=${encodeURIComponent(q)}`);
        if (mine === seq.current) {
          setResults(data);
          setActive(0);
        }
      } catch {
        if (mine === seq.current) setResults(null);
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q, searching]);

  // Go to Board needs a project: the one you are in, else your latest (BR-11).
  const currentProjectId = /^\/projects\/([^/]+)/.exec(pathname)?.[1] ?? null;
  const recentProject = recent.find((r) => r.kind === "project");
  const boardProjectId = currentProjectId ?? recentProject?.id ?? null;

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [
      {
        id: "create",
        label: "Create issue",
        icon: "add",
        tile: "bg-[#EEF5FE] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink",
        shortcut: "C",
        run: () => openCreateIssue(),
      },
    ];
    if (boardProjectId) {
      list.push({
        id: "board",
        label: "Go to Board",
        icon: "view_kanban",
        tile: "bg-[#F3F0FF] text-[#7950F2] dark:bg-cat-violet-tint dark:text-cat-violet-ink",
        href: `/projects/${boardProjectId}/board`,
      });
    }
    list.push(
      {
        id: "timesheet",
        label: "Open my timesheet",
        icon: "schedule",
        tile: "bg-[#FFF3EA] text-[#F76707] dark:bg-cat-orange-tint dark:text-cat-orange-ink",
        href: "/timesheets",
      },
      {
        id: "switch",
        label: "Switch project",
        icon: "swap_horiz",
        tile: "bg-[#EBFBEE] text-[#2B8A3E] dark:bg-cat-green-tint dark:text-cat-green-ink",
        href: "/projects",
      },
    );
    return list;
  }, [boardProjectId]);

  const matchedActions = useMemo(() => {
    if (!searching) return actions;
    const needle = q.toLowerCase();
    return actions.filter((a) => a.label.toLowerCase().includes(needle));
  }, [actions, q, searching]);

  // 03c's two ways on, as rows so ↑↓ and ↵ reach them.
  const noResultActions = useMemo<PaletteAction[]>(
    () => [
      {
        id: "search-all",
        label: "Search all issues",
        icon: "manage_search",
        tile: "",
        href: `/issues?search=${encodeURIComponent(q)}`,
      },
      { id: "create-q", label: `Create issue “${q}”`, icon: "add", tile: "", run: () => openCreateIssue({ title: q }) },
    ],
    [q],
  );

  const counts = {
    issues: results?.counts.issues ?? 0,
    projects: results?.counts.projects ?? 0,
    people: results?.counts.people ?? 0,
    actions: matchedActions.length,
  };
  const total = counts.issues + counts.projects + counts.people + counts.actions;
  const settled = searching && results !== null && !loading;
  // 03c's example key: one of the person's own recent issues, never a made-up one.
  const exampleKey = recent.find((r) => r.kind === "issue")?.key ?? null;
  const noResults = settled && total === 0;

  const groups = useMemo<Group[]>(() => {
    const show = (s: Scope) => scope === "all" || scope === s;
    const toAction = (a: PaletteAction): Row => ({ kind: "action", id: a.id, action: a });
    if (!searching) {
      const out: Group[] = [];
      const recentRows: Row[] = recent
        .filter((r) => show(r.kind === "issue" ? "issues" : "projects"))
        .map((r) =>
          r.kind === "issue"
            ? { kind: "issue", id: r.id, issue: r }
            : { kind: "project", id: r.id, project: r },
        );
      if (recentRows.length > 0 && scope !== "actions") out.push({ label: "Recent", rows: recentRows });
      if (show("actions")) out.push({ label: "Quick Actions", rows: actions.map(toAction) });
      return out;
    }
    if (!results) return [];
    const out: Group[] = [];
    if (show("issues") && results.issues.length > 0)
      out.push({ label: "Issues", rows: results.issues.map((i) => ({ kind: "issue", id: i.id, issue: i })) });
    if (show("projects") && results.projects.length > 0)
      out.push({ label: "Projects", rows: results.projects.map((p) => ({ kind: "project", id: p.id, project: p })) });
    if (show("people") && results.people.length > 0)
      out.push({ label: "People", rows: results.people.map((p) => ({ kind: "person", id: p.id, person: p })) });
    if (show("actions") && matchedActions.length > 0)
      out.push({ label: "Actions", rows: matchedActions.map(toAction) });
    return out;
  }, [searching, results, recent, scope, actions, matchedActions]);

  const rows = useMemo<Row[]>(
    () => (noResults ? noResultActions.map((a) => ({ kind: "action", id: a.id, action: a })) : groups.flatMap((g) => g.rows)),
    [groups, noResults, noResultActions],
  );
  const current = rows[Math.min(active, rows.length - 1)];

  // Keep the selected row in view as ↑↓ walk the list.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-row="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const run = useCallback(
    (row: Row | undefined, newTab = false) => {
      if (!row) return;
      const href = hrefOf(row);
      if (newTab && href) {
        window.open(href, "_blank", "noopener");
        return;
      }
      close();
      if (row.kind === "action" && row.action.run) {
        // After the palette has gone, so the dialog takes focus, not us.
        const go = row.action.run;
        requestAnimationFrame(() => go());
      } else if (href) {
        router.push(href);
      }
    },
    [close, router],
  );

  function cycleScope(step: 1 | -1) {
    const index = SCOPES.findIndex((s) => s.scope === scope);
    setScope(SCOPES[(index + step + SCOPES.length) % SCOPES.length]!.scope);
    setActive(0);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((a) => Math.min(a + 1, Math.max(rows.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(current, event.metaKey || event.ctrlKey);
    } else if (event.key === "Tab") {
      // Tab switches scope (Stitch 03); focus stays in the input, which is
      // also the dialog's only stop, so this doubles as its focus trap.
      event.preventDefault();
      cycleScope(event.shiftKey ? -1 : 1);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  }

  const footerCount = !searching
    ? "Recent & quick actions"
    : `${total >= CAP ? "99+" : total} ${total === 1 ? "result" : "results"}`;

  let rowIndex = 0;
  const optionId = (i: number) => `${listboxId}-opt-${i}`;

  return (
    <>
      <button
        type="button"
        onClick={openPalette}
        aria-label="Search"
        aria-keyshortcuts="Meta+K Control+K"
        className="flex h-9 w-full items-center gap-2 rounded-full border border-border bg-surface-sunken px-3 text-xs text-muted-foreground transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <MaterialSymbol name="search" size={18} />
        <span className="hidden flex-1 truncate text-left sm:inline">Search</span>
        <kbd className="hidden rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
          ⌘K
        </kbd>
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[rgba(11,13,18,0.32)] px-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Search"
            className="mt-24 flex w-[880px] max-w-full flex-col overflow-hidden rounded-2xl border border-[#E8EAED] bg-surface font-gsans text-foreground shadow-[0_24px_64px_rgba(16,24,40,0.18)] dark:border-border"
          >
            {/* Input row */}
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#EEF0F3] px-5 dark:border-border">
              <div className="flex flex-1 items-center gap-3">
                <MaterialSymbol name="search" size={20} className="text-muted-foreground" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActive(0);
                  }}
                  onKeyDown={onKeyDown}
                  placeholder="Search or jump to…"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={listboxId}
                  aria-autocomplete="list"
                  aria-activedescendant={current ? optionId(Math.min(active, rows.length - 1)) : undefined}
                  aria-label="Search issues, projects, people and actions"
                  className="w-full bg-transparent text-[16px] font-medium tracking-[-0.01em] text-foreground caret-[#2F7EDA] outline-none placeholder:font-normal placeholder:text-muted-foreground"
                />
              </div>
              <button
                type="button"
                tabIndex={-1}
                onClick={close}
                aria-label="Close"
                className="rounded-md border border-[#E8EAED] bg-[#F5F6F8] px-1.5 py-0.5 text-[11px] font-medium text-[#2E3440] shadow-[0_1px_1px_rgba(0,0,0,0.03)] dark:border-border dark:bg-surface-sunken dark:text-foreground-soft"
              >
                Esc
              </button>
            </div>

            {/* Scope chips */}
            <div className="flex h-11 shrink-0 items-center justify-between border-b border-[#EEF0F3] px-4 dark:border-border">
              <div role="tablist" aria-label="Scope" className="flex items-center gap-1.5">
                {SCOPES.map(({ scope: s, label }) => {
                  const on = scope === s;
                  const n = s === "all" ? total : counts[s];
                  return (
                    <button
                      key={s}
                      type="button"
                      role="tab"
                      tabIndex={-1}
                      aria-selected={on}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setScope(s);
                        setActive(0);
                      }}
                      className={cn(
                        "flex h-7 items-center gap-1 rounded-full text-[12px]",
                        on
                          ? "bg-[#EAF3FD] px-3 font-semibold text-[#1F63B8] dark:bg-accent-tint dark:text-primary-ink"
                          : "px-2.5 font-medium text-[#2E3440] hover:bg-surface-sunken dark:text-foreground-soft",
                      )}
                    >
                      <span>{label}</span>
                      {searching && settled && (
                        <span className={on ? "font-semibold" : "font-normal text-muted-foreground"}>{countLabel(n)}</span>
                      )}
                    </button>
                  );
                })}
              </div>
              <span className="text-[12px] text-muted-foreground">Tab to switch</span>
            </div>

            {/* Body */}
            {noResults ? (
              <div className="flex h-[500px] max-h-[60vh] flex-col items-center justify-center px-6 text-center" id={listboxId} role="listbox" aria-label="No results">
                <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-[#EAF3FD] text-[#2F7EDA] dark:bg-accent-tint dark:text-primary-ink">
                  <MaterialSymbol name="search" size={24} />
                </div>
                <h3 className="mb-1.5 text-[15px] font-semibold text-foreground">No matches for “{q}”</h3>
                <p className="mb-5 max-w-[380px] text-[13px] leading-[1.4] text-muted-foreground">
                  {exampleKey
                    ? `Try an issue key like ${exampleKey}, a project name or a person`
                    : "Try an issue key, a project name or a person"}
                </p>
                <div className="flex items-center gap-2.5">
                  {noResultActions.map((a, i) => (
                    <button
                      key={a.id}
                      id={optionId(i)}
                      role="option"
                      aria-selected={active === i}
                      type="button"
                      tabIndex={-1}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => run({ kind: "action", id: a.id, action: a })}
                      className={cn(
                        "flex h-[34px] items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-medium",
                        // Stitch draws both alike; the ↑↓ choice is marked, as a selected row is.
                        active === i
                          ? "border-[#B5D4F8] bg-[#EAF3FD] text-[#1F63B8] dark:border-accent-line dark:bg-accent-tint dark:text-primary-ink"
                          : "border-[#D2D6DB] bg-surface text-[#2E3440] dark:border-border dark:text-foreground-soft",
                      )}
                    >
                      <MaterialSymbol name={a.icon} size={16} className={active === i ? undefined : "text-muted-foreground"} />
                      <span>{a.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex h-[500px] max-h-[60vh]">
                <div
                  ref={listRef}
                  id={listboxId}
                  role="listbox"
                  aria-label="Results"
                  aria-busy={loading || undefined}
                  className="flex w-full shrink-0 flex-col gap-0.5 overflow-y-auto border-[#EEF0F3] p-2 dark:border-border md:w-[520px] md:border-r"
                >
                  {searching && !settled && groups.length === 0 && (
                    <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">Searching…</p>
                  )}
                  {groups.map((group, g) => (
                    <div key={group.label} role="group" aria-label={group.label} className={g > 0 ? "mt-1" : undefined}>
                      <div className="px-3 pb-0.5 pt-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                        {group.label}
                      </div>
                      <div className="flex flex-col gap-px">
                        {group.rows.map((row) => {
                          const i = rowIndex++;
                          const on = current === row;
                          return (
                            <div
                              key={`${row.kind}-${row.id}`}
                              id={optionId(i)}
                              data-row={i}
                              role="option"
                              aria-selected={on}
                              onMouseMove={() => active !== i && setActive(i)}
                              onClick={(e) => run(row, e.metaKey || e.ctrlKey)}
                            >
                              {row.kind === "issue" && <IssueRow issue={row.issue} query={searching ? q : ""} active={on} />}
                              {row.kind === "project" && <ProjectRow project={row.project} query={searching ? q : ""} active={on} />}
                              {row.kind === "person" && <PersonRow person={row.person} query={q} active={on} />}
                              {row.kind === "action" && <ActionRow action={row.action} active={on} />}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {!searching && scope === "people" && (
                    <p className="px-3 py-6 text-center text-[13px] text-muted-foreground">Type a name to find a person.</p>
                  )}
                </div>
                <div className="hidden w-[360px] shrink-0 overflow-y-auto p-5 md:block" aria-live="polite">
                  {current && <Preview row={current} onOpen={() => run(current)} onOpenNewTab={() => run(current, true)} />}
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="flex h-10 shrink-0 items-center justify-between border-t border-[#EEF0F3] bg-[#FAFBFC] px-4 text-[12px] text-muted-foreground dark:border-border dark:bg-surface-sunken">
              <div className="hidden items-center gap-4 sm:flex">
                <span className="flex items-center gap-[5px]">
                  <Kbd>↑</Kbd>
                  <Kbd>↓</Kbd>
                  <span>navigate</span>
                </span>
                <span className="flex items-center gap-[5px]">
                  <Kbd>↵</Kbd>
                  <span>open</span>
                </span>
                <span className="flex items-center gap-[5px]">
                  <Kbd>⌘↵</Kbd>
                  <span>new tab</span>
                </span>
                <span className="flex items-center gap-[5px]">
                  <Kbd>Tab</Kbd>
                  <span>scope</span>
                </span>
                <span className="flex items-center gap-[5px]">
                  <Kbd>Esc</Kbd>
                  <span>close</span>
                </span>
              </div>
              <span className="font-medium" aria-live="polite">
                {footerCount}
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Preview({ row, onOpen, onOpenNewTab }: { row: Row; onOpen: () => void; onOpenNewTab: () => void }) {
  switch (row.kind) {
    case "issue":
      return <IssuePreview issue={row.issue} onOpen={onOpen} onOpenNewTab={onOpenNewTab} />;
    case "project":
      return (
        <SimplePreview
          icon={<ProjectTile project={row.project} size={32} />}
          title={row.project.name}
          lines={[`Key ${row.project.key}`, `${row.project.openIssues} open issues`, ...(row.project.starred ? ["Starred"] : [])]}
          onOpen={onOpen}
          onOpenNewTab={onOpenNewTab}
        />
      );
    case "person":
      return (
        <SimplePreview
          icon={<UserAvatar name={row.person.name} src={row.person.avatarUrl} className="size-8 text-[12px] font-semibold" />}
          title={row.person.name}
          lines={[row.person.email, "Opens the issues assigned to them"]}
          onOpen={onOpen}
          onOpenNewTab={onOpenNewTab}
        />
      );
    case "action":
      return (
        <SimplePreview
          icon={
            <span aria-hidden className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", row.action.tile)}>
              <MaterialSymbol name={row.action.icon} size={20} />
            </span>
          }
          title={row.action.label}
          lines={row.action.shortcut ? [`Shortcut: ${row.action.shortcut}`] : []}
          onOpen={onOpen}
          onOpenNewTab={row.action.href ? onOpenNewTab : undefined}
        />
      );
  }
}
