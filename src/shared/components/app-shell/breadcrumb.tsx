"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { pageLabel } from "./nav-items";

// The page's place, on the left of the top bar (Stitch 05, 06, 08). A page
// that is deeper than the sidebar knows, such as one project, says so with
// <SetBreadcrumb>; every other page gets the name of its sidebar link.

export interface Crumb {
  label: string;
  href?: string;
  /** An issue key, drawn as Stitch 11's mono chip. */
  issueKey?: boolean;
}

// A layout and the page inside it can both set a trail (a project, then one of
// its issues). Each registers its own; the one latest in the document — the
// deepest — is shown, and leaving the issue hands the trail back to the
// project instead of clearing it (audit H-16).
type Entry = { id: string; crumbs: Crumb[]; anchor: HTMLElement };
type Store = { crumbs: Crumb[] | null; set: (entry: Entry) => void; remove: (id: string) => void };
const BreadcrumbContext = createContext<Store>({ crumbs: null, set: () => {}, remove: () => {} });

export function BreadcrumbProvider({ children }: { children: React.ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const set = useCallback(
    (entry: Entry) => setEntries((prev) => [...prev.filter((e) => e.id !== entry.id), entry]),
    [],
  );
  const remove = useCallback((id: string) => setEntries((prev) => prev.filter((e) => e.id !== id)), []);
  const deepest = entries.reduce<Entry | null>(
    (best, e) =>
      !best || best.anchor.compareDocumentPosition(e.anchor) & Node.DOCUMENT_POSITION_FOLLOWING ? e : best,
    null,
  );
  const value = useMemo(() => ({ crumbs: deepest?.crumbs ?? null, set, remove }), [deepest, set, remove]);
  return <BreadcrumbContext.Provider value={value}>{children}</BreadcrumbContext.Provider>;
}

export function SetBreadcrumb({ items }: { items: Crumb[] }) {
  const { set, remove } = useContext(BreadcrumbContext);
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const key = JSON.stringify(items);
  useEffect(() => {
    if (anchor.current) set({ id, crumbs: JSON.parse(key) as Crumb[], anchor: anchor.current });
  }, [id, key, set]);
  useEffect(() => () => remove(id), [id, remove]);
  // Only marks where in the page this trail was set.
  return <span ref={anchor} hidden />;
}

export function TopBarBreadcrumb() {
  const pathname = usePathname();
  const { crumbs } = useContext(BreadcrumbContext);
  const items = crumbs ?? [{ label: pageLabel(pathname) }];
  // Gives way slower than the search box beside it (top-bar.tsx).
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 md:shrink-[0.25]">
      <ol className="flex items-center gap-2 text-sm">
        {items.map((crumb, index) => {
          const last = index === items.length - 1;
          return (
            <li
              key={`${index}-${crumb.label}`}
              className="flex min-w-0 items-center gap-2"
            >
              {index > 0 && (
                <span className="text-muted-foreground" aria-hidden>
                  /
                </span>
              )}
              {crumb.issueKey ? (
                <span
                  className="shrink-0 rounded-[6px] bg-accent-tint px-2 py-0.5 font-mono text-[12px] font-semibold text-accent"
                  aria-current={last ? "page" : undefined}
                >
                  {crumb.label}
                </span>
              ) : last || !crumb.href ? (
                <span
                  className={
                    last
                      ? "truncate font-semibold text-foreground"
                      : "truncate text-muted-foreground"
                  }
                  aria-current={last ? "page" : undefined}
                >
                  {crumb.label}
                </span>
              ) : (
                <Link
                  href={crumb.href}
                  className="truncate rounded text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {crumb.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
