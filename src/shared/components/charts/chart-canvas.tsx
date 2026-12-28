"use client";

import { useEffect, useId, useRef, useState } from "react";
import { echarts, type EChartsOption } from "./echarts-core";
import { resolveChartTheme, type ChartTheme } from "./chart-theme";
import { chartKeyAction } from "./chart-keys";

// The one ECharts React wrapper (ADR-0036 rule 2). Loaded only through
// `chart.tsx`, which wraps it in next/dynamic({ ssr: false }) — ECharts needs a
// real DOM node and a canvas, neither of which exist during SSR.

export interface ChartCanvasProps {
  /** Builds the option from the live theme, so colours follow a theme swap. */
  buildOption: (theme: ChartTheme) => EChartsOption;
  height: number;
  /** Read by screen readers; canvas exposes no DOM of its own. */
  summary: string;
  className?: string;
  /**
   * A click on a datum opens what it counts (audit A-17). `item` is a hit on
   * the mark itself (a donut slice); `column` is anywhere in a category's
   * column, so a short bar is as easy to hit as a tall one. Canvas marks are
   * not focusable: give keyboard users the same destinations as links
   * elsewhere on the card, or pass `selectLabels`.
   */
  onSelect?: (dataIndex: number) => void;
  selectBy?: "item" | "column";
  /**
   * Opt-in keyboard path to `onSelect` (DSH-3): what each datum says, in data
   * order. With it the chart is one tab stop; the arrow keys move across the
   * data with the tooltip following, each move is announced, and Enter opens
   * the datum. Without it the chart stays out of the tab order, as before.
   */
  selectLabels?: string[];
}

export default function ChartCanvas({
  buildOption,
  height,
  summary,
  className,
  onSelect,
  selectBy = "item",
  selectLabels,
}: ChartCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);
  const drawnRef = useRef(false);
  // The latest handler, so a new closure each render doesn't rebind events.
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);
  const selectable = Boolean(onSelect);
  // The datum the keyboard is on; null until an arrow key moves there.
  const [cursor, setCursor] = useState<number | null>(null);
  const hintId = useId();
  const labels = onSelect && selectLabels?.length ? selectLabels : null;
  // A refetch can shorten the data under a cursor; past the end is nowhere.
  const active = labels && cursor !== null && cursor < labels.length ? cursor : null;
  // Bumped when the document's theme class changes, to re-resolve colours.
  const [themeEpoch, setThemeEpoch] = useState(0);

  // Dark mode is a `dark` class on <html> (tailwind darkMode: "class"), so the
  // CSS variables change without any React state changing. Without this the
  // canvas would keep the colours it was born with.
  useEffect(() => {
    const observer = new MutationObserver(() => setThemeEpoch((n) => n + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = instanceRef.current ?? echarts.init(container, undefined, { renderer: "canvas" });
    instanceRef.current = chart;

    const theme = resolveChartTheme(container);
    // Motion (ADR-0066): the first paint may draw in; a refetch only eases,
    // and reduced motion gets none at all.
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const motion = reduced
      ? { animation: false }
      : drawnRef.current
        ? { animationDuration: 300, animationDelay: 0 }
        : {};
    drawnRef.current = true;
    chart.setOption(
      {
        // Canvas produces no DOM, so this is the entire accessible
        // representation unless we also render a text summary (we do).
        aria: { enabled: true, decal: { show: false } },
        ...buildOption(theme),
        ...motion,
      },
      // Replace rather than merge: a shorter series must not leave stale points
      // from the previous option behind.
      { notMerge: true },
    );

    // Charts live in flexible layouts; without this they keep their birth size.
    const resizeObserver = new ResizeObserver(() => chart.resize());
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
    };
  }, [buildOption, themeEpoch]);

  useEffect(() => {
    const chart = instanceRef.current;
    if (!chart || !selectable) return;
    if (selectBy === "item") {
      const onClick = (params: { dataIndex?: number }) => {
        if (typeof params.dataIndex === "number") onSelectRef.current?.(params.dataIndex);
      };
      chart.on("click", onClick);
      return () => {
        chart.off("click", onClick);
      };
    }
    const zr = chart.getZr();
    const indexAt = (x: number, y: number): number | null => {
      if (!chart.containPixel({ gridIndex: 0 }, [x, y])) return null;
      const value = chart.convertFromPixel({ xAxisIndex: 0 }, [x, y]);
      const index = Array.isArray(value) ? value[0] : value;
      return typeof index === "number" && Number.isFinite(index) ? Math.round(index) : null;
    };
    const onClick = (e: { offsetX: number; offsetY: number }) => {
      const index = indexAt(e.offsetX, e.offsetY);
      if (index !== null) onSelectRef.current?.(index);
    };
    const onMove = (e: { offsetX: number; offsetY: number }) => {
      zr.setCursorStyle(indexAt(e.offsetX, e.offsetY) === null ? "default" : "pointer");
    };
    zr.on("click", onClick);
    zr.on("mousemove", onMove);
    return () => {
      zr.off("click", onClick);
      zr.off("mousemove", onMove);
    };
    // themeEpoch and buildOption re-create nothing here: the instance lives
    // for the component's life. Re-run only if the mode changes.
  }, [selectable, selectBy]);

  // Dispose only on unmount — a re-render must reuse the instance, or every
  // update leaks a canvas.
  useEffect(() => {
    return () => {
      instanceRef.current?.dispose();
      instanceRef.current = null;
    };
  }, []);

  // The tooltip is the visible cursor: the same box a pointer would raise.
  const showTip = (index: number | null) => {
    const chart = instanceRef.current;
    if (!chart) return;
    if (index === null) chart.dispatchAction({ type: "hideTip" });
    else chart.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex: index });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!labels) return;
    const action = chartKeyAction(event.key, active, labels.length);
    if (!action) return;
    event.preventDefault();
    if (action.kind === "select") {
      onSelectRef.current?.(action.index);
    } else if (action.kind === "leave") {
      setCursor(null);
      showTip(null);
    } else {
      setCursor(action.index);
      showTip(action.index);
    }
  };

  return (
    <figure className={className}>
      <div
        ref={containerRef}
        style={{ height }}
        role="img"
        aria-label={summary}
        {...(labels
          ? {
              tabIndex: 0,
              "aria-describedby": hintId,
              onKeyDown,
              onBlur: () => {
                setCursor(null);
                showTip(null);
              },
              className:
                "rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
            }
          : {})}
      />
      {/* Belt and braces: ECharts' generated description is not always read. */}
      <figcaption className="sr-only">{summary}</figcaption>
      {labels && (
        <>
          <span id={hintId} className="sr-only">
            Arrow keys move through the chart; Enter opens what the highlighted part counts.
          </span>
          <span className="sr-only" aria-live="polite">
            {active === null ? "" : labels[active]}
          </span>
        </>
      )}
    </figure>
  );
}
