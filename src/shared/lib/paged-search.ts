// A picker over a list that may be too long to read whole (FILT-29, the
// epic pickers' pattern from PERF-30): the first page is read once, filtered
// in place while it holds everything, and past it the server is searched.
// Pure decisions only, so they can be tested without a DOM.

export type SearchStatus = "loading" | "ready" | "error";

/** One page of a searched list; `hasMore` says it was cut at its size. */
export interface SearchPage<T> {
  items: T[];
  hasMore: boolean;
}

export interface SearchView<T> {
  items: T[];
  status: SearchStatus;
  /** The words the shown list answers; lags the typed ones while a search waits. */
  settledQuery: string;
  /** The shown list was cut: "Type to find more". */
  hasMore: boolean;
  /** The first page was cut, so the picker searches the server. */
  capped: boolean;
}

/** `q`, `ids` and `take` as a query string, empty values left out. */
export function searchParams(
  params: { q?: string; ids?: readonly (string | null | undefined)[]; take?: number },
  defaultTake: number,
): string {
  const sp = new URLSearchParams();
  const q = params.q?.trim();
  if (q) sp.set("q", q);
  const ids = [...new Set((params.ids ?? []).filter((id): id is string => !!id))];
  if (ids.length > 0) sp.set("ids", ids.join(","));
  if (params.take && params.take !== defaultTake) sp.set("take", String(params.take));
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

/** The server's match on a list already in hand: any part of the name, any case. */
export function matchByName<T extends { name: string }>(items: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  return items.filter((item) => item.name.toLowerCase().includes(q));
}

/**
 * What a picker shows for the words typed. A first page that held every row
 * is filtered in place, so a list of tens sees no change; past it, the
 * server's answer for the words is shown, the first page standing in (dimmed
 * by the caller) until it lands.
 */
export function searchView<T>(
  base: { status: SearchStatus; page: SearchPage<T> | null },
  server: { status: SearchStatus; settledQuery: string; page: SearchPage<T> | null },
  query: string,
  match: (items: readonly T[], query: string) => T[],
): SearchView<T> {
  const q = query.trim();
  if (base.status !== "ready" || !base.page) {
    return { items: [], status: base.status, settledQuery: "", hasMore: false, capped: false };
  }
  const capped = base.page.hasMore;
  if (!capped || q === "") {
    return { items: match(base.page.items, q), status: "ready", settledQuery: q, hasMore: capped && q === "", capped };
  }
  return {
    items: server.page?.items ?? base.page.items,
    status: server.status,
    settledQuery: server.settledQuery,
    hasMore: server.page?.hasMore ?? false,
    capped,
  };
}

/**
 * Whether a key press may act on the list shown. While a search waits out the
 * debounce or is in flight the list answers other words (ADR-0101 §2's guard).
 */
export function searchIsCurrent(view: Pick<SearchView<unknown>, "status" | "settledQuery">, query: string): boolean {
  return view.status === "ready" && view.settledQuery === query.trim();
}
