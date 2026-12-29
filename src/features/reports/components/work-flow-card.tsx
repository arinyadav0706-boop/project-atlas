"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { percentOf, sankeyLayout, type SankeyLink } from "@/shared/components/charts";
import type { IssueStatusDto, IssueTypeDto } from "@/features/issues/types/issue.types";
import {
  WORK_FLOW_PATHS,
  type ReportResultDto,
  type WorkFlowData,
  type WorkFlowPath,
} from "@/features/reports/types/report.types";
import { ReportEmpty, ReportPanel } from "./report-parts";

// Work flow (11_reports BR-6, ADR-0066, target 16c): issues → type → path →
// stage now. Drawn in SVG from the pure `sankeyLayout`, because the dots ride
// ribbon geometry that ECharts' canvas doesn't expose, and type and stage
// nodes are links that must be reachable by keyboard.

const TYPES: { id: IssueTypeDto; label: string; color: string }[] = [
  { id: "EPIC", label: "Epic", color: "hsl(var(--cat-violet))" },
  { id: "STORY", label: "Story", color: "hsl(var(--cat-green))" },
  { id: "TASK", label: "Task", color: "hsl(var(--cat-blue))" },
  { id: "BUG", label: "Bug", color: "hsl(var(--cat-pink))" },
  { id: "SUBTASK", label: "Subtask", color: "hsl(var(--cat-cyan))" },
];
const PATHS: Record<WorkFlowPath, { label: string; color: string }> = {
  NOT_STARTED: { label: "Not started", color: "hsl(var(--neutral))" },
  STRAIGHT: { label: "Straight through", color: "hsl(var(--cat-blue))" },
  SENT_BACK: { label: "Sent back", color: "hsl(var(--cat-orange))" },
};
const STAGES: { id: IssueStatusDto; label: string; color: string }[] = [
  { id: "TODO", label: "To do", color: "hsl(var(--neutral))" },
  { id: "IN_PROGRESS", label: "In progress", color: "hsl(var(--cat-blue))" },
  { id: "IN_REVIEW", label: "In review", color: "hsl(var(--cat-violet))" },
  { id: "DONE", label: "Done", color: "hsl(var(--cat-green))" },
];
const ALL_COLOR = "hsl(var(--foreground-soft))";

// A node link's hit area (audit A-18). An SVG <a> is hit only where its
// children paint, so the gap between label and bar, and a bar a couple of
// pixels tall, were holes a pointer fell through to the ribbons. One
// transparent rect spans the label and the bar, at least HIT_MIN tall.
const HIT_MIN = 24;
const CHAR_PX = 7.4; // 13px Inter, digits and lower case, generously
function labelWidth(...parts: string[]): number {
  return parts.join("  ").length * CHAR_PX;
}
const N = (n: number) => n.toLocaleString("en-US");

interface Totals {
  type: Map<IssueTypeDto, number>;
  path: Map<WorkFlowPath, number>;
  stage: Map<IssueStatusDto, number>;
  typePath: Map<string, number>;
}

function totalsOf(data: WorkFlowData): Totals {
  const t: Totals = { type: new Map(), path: new Map(), stage: new Map(), typePath: new Map() };
  const add = <K,>(m: Map<K, number>, k: K, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  for (const f of data.flows) {
    add(t.type, f.type, f.count);
    add(t.path, f.path, f.count);
    add(t.stage, f.stage, f.count);
    add(t.typePath, `${f.type}|${f.path}`, f.count);
  }
  return t;
}

/** One sentence a screen reader gets instead of the picture. */
function summaryOf(data: WorkFlowData, t: Totals): string {
  const types = TYPES.filter((x) => t.type.get(x.id)).map((x) => `${N(t.type.get(x.id)!)} ${x.label.toLowerCase()}`);
  const paths = WORK_FLOW_PATHS.map((p) => `${N(t.path.get(p) ?? 0)} ${PATHS[p].label.toLowerCase()}`);
  const stages = STAGES.map((s) => `${N(t.stage.get(s.id) ?? 0)} ${s.label.toLowerCase()}`);
  return `${N(data.total)} issues: ${types.join(", ")}. ${paths.join(", ")} (${percentOf(t.path.get("SENT_BACK") ?? 0, data.total)}% sent back). Now ${stages.join(", ")}.`;
}

// Hover highlights a whole trajectory. A node lights every ribbon tagged with
// it; a ribbon lights every ribbon whose tags agree with its own.
interface Tags {
  type?: IssueTypeDto;
  path?: WorkFlowPath;
  stage?: IssueStatusDto;
}
type Focus = { mode: "node" | "link"; tags: Tags; text: string } | null;

function lit(focus: Focus, tags: Tags): boolean {
  if (!focus) return true;
  const keys = ["type", "path", "stage"] as const;
  if (focus.mode === "node") return keys.every((k) => !focus.tags[k] || tags[k] === focus.tags[k]);
  return keys.every((k) => !focus.tags[k] || !tags[k] || tags[k] === focus.tags[k]);
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia("(prefers-reduced-motion: reduce)");
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => true,
  );
}

/** Deterministic 0–1 from indices, so a re-render never reshuffles the dots. */
function jitter(a: number, b: number, c: number): number {
  const x = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
  return x - Math.floor(x);
}

const HEIGHT = 480;
const BOX = { nodeWidth: 18, nodeGap: 16, left: 84, right: 170, top: 44 };

function WorkFlowChart({
  data,
  totals,
  hrefFor,
}: {
  data: WorkFlowData;
  totals: Totals;
  hrefFor: (filter: { type?: IssueTypeDto; status?: IssueStatusDto }) => string;
}) {
  const router = useRouter();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [width, setWidth] = useState(0);
  const [focus, setFocus] = useState<Focus>(null);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry!.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Dots stop when the card is off screen (ADR-0066).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || reduced) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry!.isIntersecting) svg.unpauseAnimations();
      else svg.pauseAnimations();
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [reduced, width]);

  const layout = useMemo(() => {
    if (width === 0) return null;
    const nodes = [
      { id: "all", column: 0, value: data.total },
      ...TYPES.map((x) => ({ id: `t:${x.id}`, column: 1, value: totals.type.get(x.id) ?? 0 })),
      ...WORK_FLOW_PATHS.map((p) => ({ id: `p:${p}`, column: 2, value: totals.path.get(p) ?? 0 })),
      ...STAGES.map((s) => ({ id: `s:${s.id}`, column: 3, value: totals.stage.get(s.id) ?? 0 })),
    ];
    const links = [
      ...TYPES.map((x) => ({ source: "all", target: `t:${x.id}`, value: totals.type.get(x.id) ?? 0 })),
      ...TYPES.flatMap((x) =>
        WORK_FLOW_PATHS.map((p) => ({ source: `t:${x.id}`, target: `p:${p}`, value: totals.typePath.get(`${x.id}|${p}`) ?? 0 })),
      ),
      // Path → stage ribbons stay split by type, so colour follows the work.
      ...data.flows.map((f) => ({ source: `p:${f.path}`, target: `s:${f.stage}`, value: f.count, type: f.type })),
    ];
    return sankeyLayout(nodes, links, { ...BOX, width, height: HEIGHT });
  }, [width, data, totals]);

  const typeOf = (id: string) => TYPES.find((x) => `t:${x.id}` === id);
  const tagsOf = (l: SankeyLink & { type?: IssueTypeDto }): Tags => {
    if (l.source === "all") return { type: typeOf(l.target)!.id };
    if (l.source.startsWith("t:")) return { type: typeOf(l.source)!.id, path: l.target.slice(2) as WorkFlowPath };
    return { type: l.type, path: l.source.slice(2) as WorkFlowPath, stage: l.target.slice(2) as IssueStatusDto };
  };
  const colorOf = (tags: Tags) => TYPES.find((x) => x.id === tags.type)?.color ?? ALL_COLOR;
  const pct = (n: number) => `${percentOf(n, data.total)}%`;

  const linkText = (tags: Tags, value: number) => {
    const type = TYPES.find((x) => x.id === tags.type)!.label;
    if (!tags.path) return `${type} · ${N(value)} issues`;
    if (!tags.stage) return `${type} → ${PATHS[tags.path].label} · ${N(value)}`;
    return `${type} · ${PATHS[tags.path].label} → ${STAGES.find((s) => s.id === tags.stage)!.label} · ${N(value)}`;
  };

  const point = (e: React.MouseEvent) => {
    const box = wrapRef.current!.getBoundingClientRect();
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top });
  };
  const clear = () => {
    setFocus(null);
    setTip(null);
  };
  const go = (href: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    router.push(href);
  };

  return (
    <div ref={wrapRef} className="relative mt-2" onMouseLeave={clear}>
      {layout && (
        <svg ref={svgRef} width={width} height={HEIGHT} className="block overflow-visible" role="group" aria-label="Work flow chart. Type and stage nodes open the matching issues.">
          {/* Only the type and stage links are exposed; the summary paragraph and the table carry the rest. */}
          <defs>
            {TYPES.map((x) => (
              <linearGradient key={x.id} id={`wf-in-${x.id}`} gradientUnits="userSpaceOnUse" x1={BOX.left} x2={layout.nodes.find((n) => n.id === `t:${x.id}`)?.x ?? width}>
                <stop offset="0" stopColor="hsl(var(--neutral))" />
                <stop offset="0.75" stopColor={x.color} />
              </linearGradient>
            ))}
            <filter id="wf-card" x="-20%" y="-30%" width="140%" height="170%">
              <feDropShadow dx="0" dy="3" stdDeviation="5" floodColor="rgb(16 24 40)" floodOpacity="0.1" />
            </filter>
          </defs>

          {/* Column heads */}
          {[
            { col: "all", text: `${N(data.total)} issues` },
            { col: "t:", text: "by type" },
            { col: "p:", text: `${pct(totals.path.get("SENT_BACK") ?? 0)} sent back` },
            { col: "s:", text: `${N(totals.stage.get("DONE") ?? 0)} done · ${N(data.total - (totals.stage.get("DONE") ?? 0))} open` },
          ].map((h) => {
            const node = layout.nodes.find((n) => n.id.startsWith(h.col));
            if (!node) return null;
            const cx = node.x + BOX.nodeWidth / 2;
            return (
              <g key={h.col} aria-hidden>
                <text x={cx} y={14} textAnchor="middle" className="fill-muted-foreground text-xs">
                  {h.text}
                </text>
                <line x1={cx} x2={cx} y1={22} y2={38} className="stroke-border-strong" strokeDasharray="2 4" />
              </g>
            );
          })}

          {/* Ribbons */}
          <g fill="none" aria-hidden>
            {layout.links.map((l, i) => {
              const tags = tagsOf(l);
              const on = lit(focus, tags);
              return (
                <path
                  key={i}
                  d={l.path}
                  stroke={l.source === "all" ? `url(#wf-in-${tags.type})` : colorOf(tags)}
                  strokeWidth={Math.max(l.width, 1)}
                  strokeOpacity={focus ? (on ? 0.6 : 0.08) : 0.36}
                  className="transition-[stroke-opacity] duration-150"
                  onMouseEnter={() => setFocus({ mode: "link", tags, text: linkText(tags, l.value) })}
                  onMouseMove={point}
                />
              );
            })}
          </g>

          {/* Dots drift along the ribbons: none under reduced motion or in print. */}
          {!reduced && (
            <g className="pointer-events-none print:hidden" aria-hidden>
              {layout.links.flatMap((l, i) => {
                const tags = tagsOf(l);
                const count = Math.max(1, Math.round((l.value / data.total) * 14));
                return Array.from({ length: count }, (_, j) => {
                  const dur = 6 + 4 * jitter(i, j, 1);
                  return (
                    <circle
                      key={`${i}-${j}`}
                      r={3.5}
                      fill={colorOf(tags)}
                      stroke="hsl(var(--surface))"
                      strokeWidth={1.5}
                      opacity={lit(focus, tags) ? 1 : 0.15}
                    >
                      <animateMotion dur={`${dur.toFixed(2)}s`} begin={`-${(dur * jitter(i, j, 2)).toFixed(2)}s`} repeatCount="indefinite" path={l.path} />
                    </circle>
                  );
                });
              })}
            </g>
          )}

          {/* Nodes and their labels */}
          {layout.nodes.map((n) => {
            const cy = n.y + n.height / 2;
            const halo = { paintOrder: "stroke" as const, stroke: "hsl(var(--surface))", strokeWidth: 4, strokeLinejoin: "round" as const };
            if (n.id === "all") {
              return (
                <g key={n.id} aria-hidden>
                  <rect x={n.x} y={n.y} width={BOX.nodeWidth} height={n.height} rx={5} fill={ALL_COLOR} />
                  <text x={n.x - 10} y={cy - 4} textAnchor="end" className="fill-foreground text-[13px]">Issues</text>
                  <text x={n.x - 10} y={cy + 15} textAnchor="end" className="fill-foreground text-[15px] font-bold">{N(data.total)}</text>
                </g>
              );
            }
            if (n.id.startsWith("t:")) {
              const t = typeOf(n.id)!;
              const tags = { type: t.id };
              return (
                <a
                  key={n.id}
                  href={hrefFor({ type: t.id })}
                  onClick={go(hrefFor({ type: t.id }))}
                  aria-label={`${t.label}: ${N(n.value)} issues, ${pct(n.value)}. Open them.`}
                  className="focus:outline-none [&:focus-visible>rect:first-of-type]:[stroke:hsl(var(--focus-ring))] [&:focus-visible>rect:first-of-type]:[stroke-width:2px]"
                  onMouseEnter={() => setFocus({ mode: "node", tags, text: `${t.label} · ${N(n.value)} issues · ${pct(n.value)}` })}
                  onMouseMove={point}
                  onFocus={() => setFocus({ mode: "node", tags, text: `${t.label} · ${N(n.value)} issues` })}
                  onBlur={clear}
                >
                  {(() => {
                    const w = labelWidth(t.label, N(n.value), pct(n.value)) + 14;
                    const h = Math.max(n.height, HIT_MIN);
                    return <rect x={n.x - w} y={cy - h / 2} width={w + BOX.nodeWidth} height={h} rx={6} fill="transparent" className="cursor-pointer" />;
                  })()}
                  <rect x={n.x} y={n.y} width={BOX.nodeWidth} height={n.height} rx={5} fill={t.color} className="cursor-pointer" />
                  <text x={n.x - 10} y={cy + 4.5} textAnchor="end" className="cursor-pointer text-[13px]" style={halo}>
                    <tspan className="fill-foreground font-medium">{t.label}</tspan>
                    <tspan dx={5} className="fill-foreground font-bold">{N(n.value)}</tspan>
                    <tspan dx={5} className="fill-muted-foreground">{pct(n.value)}</tspan>
                  </text>
                </a>
              );
            }
            if (n.id.startsWith("p:")) {
              const p = n.id.slice(2) as WorkFlowPath;
              const w = 148;
              const h = 50;
              const x0 = n.x - w - 12;
              const y0 = Math.min(Math.max(cy - h / 2, BOX.top), HEIGHT - h);
              return (
                <g
                  key={n.id}
                  aria-hidden
                  onMouseEnter={() => setFocus({ mode: "node", tags: { path: p }, text: `${PATHS[p].label} · ${N(n.value)} issues · ${pct(n.value)}` })}
                  onMouseMove={point}
                >
                  <rect x={n.x} y={n.y} width={BOX.nodeWidth} height={n.height} rx={5} fill={PATHS[p].color} />
                  <g filter="url(#wf-card)">
                    <rect x={x0} y={y0} width={w} height={h} rx={12} className="fill-surface stroke-border" />
                  </g>
                  <circle cx={x0 + 17} cy={y0 + 18} r={4.5} fill={PATHS[p].color} />
                  <text x={x0 + 29} y={y0 + 22.5} className="fill-foreground text-[13px] font-semibold">{PATHS[p].label}</text>
                  <text x={x0 + 13} y={y0 + 40} className="fill-muted-foreground text-xs">
                    {N(n.value)} issues · {pct(n.value)}
                  </text>
                </g>
              );
            }
            const s = STAGES.find((x) => `s:${x.id}` === n.id)!;
            return (
              <a
                key={n.id}
                href={hrefFor({ status: s.id })}
                onClick={go(hrefFor({ status: s.id }))}
                aria-label={`${s.label}: ${N(n.value)} issues, ${pct(n.value)}. Open them.`}
                className="focus:outline-none [&:focus-visible>rect:first-of-type]:[stroke:hsl(var(--focus-ring))] [&:focus-visible>rect:first-of-type]:[stroke-width:2px]"
                onMouseEnter={() => setFocus({ mode: "node", tags: { stage: s.id }, text: `${s.label} · ${N(n.value)} issues · ${pct(n.value)}` })}
                onMouseMove={point}
                onFocus={() => setFocus({ mode: "node", tags: { stage: s.id }, text: `${s.label} · ${N(n.value)} issues` })}
                onBlur={clear}
              >
                {(() => {
                  const w = labelWidth(s.label, N(n.value), pct(n.value)) + 16;
                  const h = Math.max(n.height, HIT_MIN);
                  return <rect x={n.x} y={cy - h / 2} width={BOX.nodeWidth + w} height={h} rx={6} fill="transparent" className="cursor-pointer" />;
                })()}
                <rect x={n.x} y={n.y} width={BOX.nodeWidth} height={n.height} rx={5} fill={s.color} className="cursor-pointer" />
                <text x={n.x + BOX.nodeWidth + 12} y={cy + 4.5} className="cursor-pointer text-[13px]" style={halo}>
                  <tspan className="fill-foreground font-medium">{s.label}</tspan>
                  <tspan dx={5} className="fill-foreground font-bold">{N(n.value)}</tspan>
                  <tspan dx={5} className="fill-muted-foreground">{pct(n.value)}</tspan>
                </text>
              </a>
            );
          })}
        </svg>
      )}
      {focus && tip && (
        <div
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-foreground px-2.5 py-1.5 text-[11px] font-medium text-surface shadow-pop tabular-nums"
          style={{ left: Math.min(tip.x + 12, width - 220), top: tip.y + 14 }}
        >
          {focus.text}
        </div>
      )}
    </div>
  );
}

/** "View as table": the same numbers, one row per type. */
function WorkFlowTable({ data, totals }: { data: WorkFlowData; totals: Totals }) {
  const types = TYPES.filter((x) => totals.type.get(x.id));
  const cell = (type: IssueTypeDto, key: { path?: WorkFlowPath; stage?: IssueStatusDto }) =>
    data.flows
      .filter((f) => f.type === type && (!key.path || f.path === key.path) && (!key.stage || f.stage === key.stage))
      .reduce((n, f) => n + f.count, 0);
  const TH = "px-3 py-2 text-right font-medium";
  const TD = "px-3 py-2 text-right tabular-nums";
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[720px] text-[13px]">
        <caption className="sr-only">Work flow by type: path and stage now</caption>
        <thead className="border-b border-border text-[11px] uppercase tracking-[0.04em] text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2 text-left font-medium">Type</th>
            <th scope="col" className={TH}>Issues</th>
            {WORK_FLOW_PATHS.map((p) => (
              <th key={p} scope="col" className={TH}>{PATHS[p].label}</th>
            ))}
            {STAGES.map((s) => (
              <th key={s.id} scope="col" className={TH}>{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {types.map((t) => (
            <tr key={t.id} className="border-b border-border-subtle">
              <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-medium text-foreground">
                <span className="mr-2 inline-block size-2 rounded-full" style={{ background: t.color }} aria-hidden />
                {t.label}
              </th>
              <td className={cn(TD, "font-semibold")}>{N(totals.type.get(t.id) ?? 0)}</td>
              {WORK_FLOW_PATHS.map((p) => (
                <td key={p} className={TD}>{N(cell(t.id, { path: p }))}</td>
              ))}
              {STAGES.map((s) => (
                <td key={s.id} className={TD}>{N(cell(t.id, { stage: s.id }))}</td>
              ))}
            </tr>
          ))}
          <tr className="font-semibold">
            <th scope="row" className="px-3 py-2 text-left">All</th>
            <td className={TD}>{N(data.total)}</td>
            {WORK_FLOW_PATHS.map((p) => (
              <td key={p} className={TD}>{N(totals.path.get(p) ?? 0)}</td>
            ))}
            {STAGES.map((s) => (
              <td key={s.id} className={TD}>{N(totals.stage.get(s.id) ?? 0)}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function WorkFlowCard({ initial, projectId }: { initial: WorkFlowData; projectId: string }) {
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [table, setTable] = useState(false);
  const totals = useMemo(() => totalsOf(data), [data]);

  const scope = useCallback(
    async (sprintId: string | null) => {
      setLoading(true);
      try {
        const query = sprintId ? `?sprintId=${encodeURIComponent(sprintId)}` : "";
        const result = await apiRequest<ReportResultDto>(`/api/projects/${projectId}/reports/work-flow${query}`);
        setData(result.data as WorkFlowData);
      } finally {
        setLoading(false);
      }
    },
    [projectId],
  );

  const hrefFor = useCallback(
    (filter: { type?: IssueTypeDto; status?: IssueStatusDto }) => {
      const q = new URLSearchParams();
      if (filter.type) q.set("type", filter.type);
      if (filter.status) q.set("status", filter.status);
      if (data.sprint) q.set("sprintId", data.sprint.id);
      return `/projects/${projectId}/issues?${q.toString()}`;
    },
    [data.sprint, projectId],
  );

  const options = [{ id: null, label: "All live issues" }, ...(data.activeSprint ? [{ id: data.activeSprint.id, label: data.activeSprint.name }] : [])];
  const summary = data.total > 0 ? summaryOf(data, totals) : "";

  return (
    <ReportPanel
      id="report-work-flow"
      title="Work flow"
      actions={
        <>
          {options.length > 1 && (
            <div role="group" aria-label="Scope" className="flex rounded-full bg-muted p-[3px] text-xs font-medium">
              {options.map((o) => {
                const on = (data.sprint?.id ?? null) === o.id;
                return (
                  <button
                    key={o.label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => !on && scope(o.id)}
                    className={cn(
                      "rounded-full px-3 py-[5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                      on ? "bg-surface text-foreground shadow-card" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
          )}
          {data.total > 0 && (
            <button
              type="button"
              aria-pressed={table}
              onClick={() => setTable((t) => !t)}
              // Below 900px the table is the only view, so there is nothing to switch.
              className="hidden h-7 min-[900px]:flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 text-xs font-medium text-foreground-soft hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <MaterialSymbol name={table ? ms.show_chart_opsz24 : ms.table_rows_opsz24} size={16} />
              {table ? "View as chart" : "View as table"}
            </button>
          )}
        </>
      }
      footer={
        <div className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
          <span>
            Sent back = moved to an earlier status at least once, from status history
            {data.untracked > 0 &&
              ` · ${N(data.untracked)} moved before history was kept and count as straight through`}
          </span>
          <span className="tabular-nums">
            {data.sprint
              ? `${N(data.total)} issues in ${data.sprint.name}, Done included`
              : `${N(data.total)} live issues, Done included`}
          </span>
        </div>
      }
    >
      <p className="mt-2 text-[13px] text-muted-foreground sm:-mt-1">
        What kind of work comes in, whether it gets sent back, and where it is now
      </p>
      <div className={cn("transition-opacity", loading && "opacity-60")}>
        {data.total === 0 ? (
          <ReportEmpty icon={ms.show_chart_opsz24} tone="blue" title="No issues yet">
            Work flow appears once the {data.sprint ? "sprint" : "project"} has issues.
          </ReportEmpty>
        ) : (
          <>
            <p className="sr-only">{summary}</p>
            {/* Below 900px the table replaces the chart (ADR-0066 §6). */}
            <div className={table ? "hidden" : "hidden min-[900px]:block"}>
              <WorkFlowChart data={data} totals={totals} hrefFor={hrefFor} />
            </div>
            <div className={table ? "block" : "min-[900px]:hidden"}>
              <WorkFlowTable data={data} totals={totals} />
            </div>
          </>
        )}
      </div>
    </ReportPanel>
  );
}
