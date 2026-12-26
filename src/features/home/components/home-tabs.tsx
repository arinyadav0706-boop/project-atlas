"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { HomePanel } from "@/features/home/components/home-panel";
import type { HomePanelId } from "@/features/home/lib/home-layout";

export interface HomeTab {
  id: string;
  label: string;
  /** "151", "7+"; drawn beside the label on every tab. */
  count?: string;
  /** The panel header's note while this tab is shown. */
  note?: ReactNode;
  /** The panel header's link while this tab is shown. */
  link?: { href: string; label: string };
  /** Rendered on the server; this component only chooses which one shows. */
  content: ReactNode;
}

/**
 * A Home panel whose tabs switch at once (02_home BR-13, BR-14).
 *
 * Every tab's list arrives with the page, so a click changes what shows
 * without a server round trip. The tabs used to be links that re-rendered the
 * whole page, and on a slow connection a click looked dead for seconds. The
 * URL parameter is replaced in step (not pushed: a tab is not a page to go
 * back to), so the tab is still linkable and survives a reload.
 */
export function HomeTabs({
  id,
  title,
  param,
  label,
  initial,
  tabs,
  size = "md",
  link,
  wide,
  hide,
  className,
}: {
  id: string;
  title: string;
  /** The URL parameter that names the tab. The first tab is its default and leaves it out. */
  param: string;
  label: string;
  initial: string;
  tabs: HomeTab[];
  size?: "md" | "sm";
  /** The header link when the tab shown has none of its own. */
  link?: { href: string; label: string };
  wide?: boolean;
  hide?: HomePanelId;
  className?: string;
}) {
  const [active, setActive] = useState(() => (tabs.some((t) => t.id === initial) ? initial : tabs[0]!.id));
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const base = useId();
  const current = tabs.find((t) => t.id === active) ?? tabs[0]!;

  const select = (tabId: string) => {
    setActive(tabId);
    const url = new URL(window.location.href);
    if (tabId === tabs[0]!.id) url.searchParams.delete(param);
    else url.searchParams.set(param, tabId);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  };

  // The WAI-ARIA tabs pattern: arrows move and select, Home and End jump.
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = tabs.length - 1;
    const next =
      event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (next === null) return;
    event.preventDefault();
    select(tabs[next]!.id);
    refs.current[next]?.focus();
  };

  return (
    <HomePanel
      id={id}
      title={title}
      note={current.note}
      link={current.link ?? link}
      wide={wide}
      hide={hide}
      className={className}
      tabs={
        <div
          role="tablist"
          aria-label={label}
          className={cn(
            "flex items-center overflow-x-auto border-b border-border-subtle",
            size === "md" ? "mt-2.5 gap-5" : "mt-2 gap-4",
          )}
        >
          {tabs.map((tab, index) => {
            const selected = tab.id === current.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  refs.current[index] = el;
                }}
                type="button"
                role="tab"
                id={`${base}-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`${base}-panel`}
                tabIndex={selected ? 0 : -1}
                onClick={() => select(tab.id)}
                onKeyDown={(event) => onKeyDown(event, index)}
                className={cn(
                  "relative flex shrink-0 items-center whitespace-nowrap rounded-sm transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus",
                  size === "md" ? "pb-2 text-[13px]" : "pb-1.5 text-[12.5px]",
                  selected
                    ? "font-semibold text-accent after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-accent"
                    : "font-medium text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
                {tab.count !== undefined && (
                  <span
                    className={cn(
                      "ml-1.5 rounded-full px-1.5 text-[11px] tabular-nums",
                      selected ? "bg-cat-blue-tint text-cat-blue-ink" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      }
    >
      <div
        role="tabpanel"
        id={`${base}-panel`}
        aria-labelledby={`${base}-tab-${current.id}`}
        className="flex min-h-0 flex-1 flex-col"
      >
        {current.content}
      </div>
    </HomePanel>
  );
}
