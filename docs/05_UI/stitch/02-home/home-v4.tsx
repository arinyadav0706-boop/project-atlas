// SCREEN 02 — Home v4 (design candidate, built directly in code).
// Fixes the Stitch Home versions: flat single-blue palette, identical KPI
// cards, wrapping keys/status chips, square-ish cards, faded secondary text.
import type { CSSProperties, ReactNode } from "react";
import {
  AlertTriangle, AtSign, Ban, Bell, BookMarked, Bug, CalendarDays, CheckCircle2, ChevronRight,
  Clock, Eye, FolderKanban, GitPullRequest, HelpCircle, Home, LayoutDashboard, LineChart,
  ListTodo, Map, Plus, Search, Settings, SlidersHorizontal, Sparkles, Star, Timer, TrendingUp,
} from "lucide-react";

/* ------------------------------ Tokens ------------------------------ */
const C = {
  canvas: "#F4F7FB",
  ink: "#0F1B2D",
  ink2: "#4A5468",
  ink3: "#6B7385",
  line: "#EEF1F6",
  well: "#F6F8FC",
  blue: "#276ECA", blueInk: "#1B5FB8", blueTint: "#E8F1FC",
  amber: "#C97A2C", amberInk: "#9A5A1C", amberTint: "#FBF1E6",
  violet: "#7A5CD6", violetInk: "#5B3FB8", violetTint: "#F0ECFB",
  red: "#D9383A", redInk: "#B42326", redTint: "#FDECEE",
  teal: "#1A9C95", tealInk: "#12726D", tealTint: "#E5F5F3",
  navy: "#0B2545",
};
const CARD: CSSProperties = {
  background: "#fff",
  borderRadius: 24,
  boxShadow: "0 1px 2px rgba(15,40,80,0.05), 0 10px 30px rgba(15,40,80,0.07)",
};
const HERO =
  "linear-gradient(120deg, #062F5A 0%, #0A4D8C 32%, #1371C3 58%, #3AA1F0 82%, #7DC3F8 100%)";
const NUM: CSSProperties = { fontVariantNumeric: "tabular-nums" };

/* ------------------------------ Shell ------------------------------- */
function Eagle({ s = 22 }: { s?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={s} height={s} aria-hidden>
      <path fill="#fff" d="M32 20c-2.4 0-4.2 1.5-5 3.6C21 18 12.5 15.6 4 16.6c6.2 3 11 7 13.8 12.2-3.8-.9-7.8-.2-11 1.8 6 1 11 3.8 14.6 8L32 48l10.6-9.4c3.6-4.2 8.6-7 14.6-8-3.2-2-7.2-2.7-11-1.8C49 23.6 53.8 19.6 60 16.6c-8.5-1-17 1.4-23 7-.8-2.1-2.6-3.6-5-3.6z" />
    </svg>
  );
}

function Sidebar() {
  const group = (title: string, items: [typeof Home, string, boolean?][]) => (
    <div className="mt-5">
      <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: C.ink3 }}>{title}</p>
      {items.map(([I, label, active]) => (
        <a key={label} className="flex h-10 items-center gap-3 rounded-full px-3 text-[14px]"
          style={active ? { background: C.blueTint, color: C.blueInk, fontWeight: 600 } : { color: C.ink2 }}>
          <I className="h-[18px] w-[18px]" strokeWidth={active ? 2.2 : 1.8} /> {label}
        </a>
      ))}
    </div>
  );
  const recent: [string, string][] = [["Sprint 24", C.blue], ["Platform Core", C.violet], ["Mobile Redesign", C.teal]];
  return (
    <aside className="sticky top-0 flex h-screen w-[248px] flex-shrink-0 flex-col bg-white px-3 py-4" style={{ boxShadow: "1px 0 0 #E8EDF5" }}>
      <div className="flex items-center gap-2.5 px-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: C.blue }}><Eagle /></span>
        <div><p className="text-[16px] font-bold leading-none" style={{ color: C.ink }}>EAGLES</p>
          <p className="mt-1 text-[11px]" style={{ color: C.ink3 }}>Work platform</p></div>
      </div>
      {group("Personal", [[Home, "Home", true], [CheckCircle2, "My issues"], [Timer, "Timesheets"], [ListTodo, "Backlog"]])}
      {group("Workspace", [[FolderKanban, "Projects"], [LayoutDashboard, "Sprints & boards"], [Map, "Roadmaps"], [LineChart, "Dashboards"], [TrendingUp, "Reports"]])}
      <div className="mt-5">
        <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: C.ink3 }}>Recent</p>
        {recent.map(([r, c]) => (
          <a key={r} className="flex h-9 items-center gap-3 rounded-full px-3 text-[14px]" style={{ color: C.ink2 }}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} /> {r}
          </a>
        ))}
      </div>
      <div className="mt-auto flex items-center gap-3 rounded-[20px] p-2.5" style={{ background: C.well }}>
        <span className="flex h-9 w-9 items-center justify-center rounded-full text-[13px] font-semibold text-white" style={{ background: C.blue }}>AY</span>
        <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-semibold" style={{ color: C.ink }}>Arin Yadav</p>
          <p className="text-[11px]" style={{ color: C.ink3 }}>Enterprise lead</p></div>
        <Settings className="h-4 w-4" style={{ color: C.ink3 }} />
      </div>
    </aside>
  );
}

function TopBar() {
  return (
    <header className="sticky top-0 z-10 flex h-16 items-center gap-4 bg-white/90 px-8 backdrop-blur" style={{ boxShadow: "0 1px 0 #E8EDF5" }}>
      <div className="flex h-10 w-[480px] items-center gap-2.5 rounded-full px-4 text-[14px]" style={{ background: "#F1F4F9", color: C.ink3 }}>
        <Search className="h-4 w-4" /> Search issues, projects, people…
        <span className="ml-auto rounded-md bg-white px-1.5 text-[11px] font-medium" style={{ color: C.ink3 }}>⌘K</span>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <button className="flex h-10 items-center gap-1.5 rounded-full px-4 text-[14px] font-medium text-white" style={{ background: C.blue }}><Plus className="h-4 w-4" /> Create</button>
        {[Bell, HelpCircle].map((I, i) => (
          <span key={i} className="relative flex h-10 w-10 items-center justify-center rounded-full" style={{ color: C.ink2 }}>
            <I className="h-5 w-5" />{i === 0 && <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full ring-2 ring-white" style={{ background: C.red }} />}
          </span>
        ))}
      </div>
    </header>
  );
}

/* ------------------------------ Pieces ------------------------------ */
function Pill({ children, bg, fg }: { children: ReactNode; bg: string; fg: string }) {
  return <span className="inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold" style={{ background: bg, color: fg }}>{children}</span>;
}
function CardHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-4">
      <div><h3 className="text-[17px] font-semibold tracking-tight" style={{ color: C.ink }}>{title}</h3>
        {sub && <p className="mt-0.5 text-[13px]" style={{ color: C.ink3 }}>{sub}</p>}</div>
      {right}
    </div>
  );
}
function Spark({ color, pts }: { color: string; pts: number[] }) {
  const max = Math.max(...pts), min = Math.min(...pts);
  const d = pts.map((p, i) => `${(i / (pts.length - 1)) * 100},${22 - ((p - min) / (max - min || 1)) * 18}`).join(" L");
  return (
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-6 w-full">
      <path d={`M${d}`} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* ------------------------------ Hero + KPIs ------------------------- */
function Hero() {
  return (
    <section className="relative overflow-hidden px-8 pb-16 pt-7" style={{ background: HERO, borderRadius: 28 }}>
      <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
      <div className="relative flex items-start justify-between gap-6">
        <div>
          <p className="text-[13px] font-medium text-white/75">Friday, 13 November</p>
          <h1 className="mt-1 text-[30px] font-bold tracking-tight text-white">Good morning, Arin</h1>
          <p className="mt-1.5 flex items-center gap-2 text-[15px] text-white/85">
            5 issues due this week ·
            <span className="rounded-full px-2.5 py-0.5 text-[13px] font-semibold text-white" style={{ background: "rgba(255,255,255,0.18)" }}>2 blocked</span>
            · Sprint 24 ends Tuesday
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium text-white" style={{ background: "rgba(255,255,255,0.14)", border: "1px solid rgba(255,255,255,0.26)" }}>
            <CalendarDays className="h-4 w-4" /> 9–15 Nov
          </span>
          <div className="flex h-10 items-center rounded-full p-1" style={{ background: "rgba(255,255,255,0.14)", border: "1px solid rgba(255,255,255,0.26)" }}>
            {["This week", "Sprint", "30 days"].map((t, i) => (
              <span key={t} className="flex h-8 items-center rounded-full px-3.5 text-[13px] font-medium"
                style={i === 0 ? { background: "#fff", color: "#0A4D8C" } : { color: "#fff" }}>{t}</span>
            ))}
          </div>
          <span className="flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium text-white" style={{ border: "1px solid rgba(255,255,255,0.26)" }}>
            <SlidersHorizontal className="h-4 w-4" /> Customize
          </span>
        </div>
      </div>
    </section>
  );
}

const KPIS = [
  { label: "My open issues", value: "12", delta: "▼ 3", caption: "3 high priority", icon: CheckCircle2, c: C.blue, ink: C.blueInk, tint: C.blueTint, spark: [16, 15, 15, 14, 13, 13, 12] },
  { label: "Due this week", value: "5", delta: "2 today", caption: "1 overdue", icon: Clock, c: C.amber, ink: C.amberInk, tint: C.amberTint, spark: [2, 3, 3, 4, 4, 5, 5] },
  { label: "In review", value: "4", delta: "On track", caption: "Avg turnaround 3.2h", icon: Eye, c: C.violet, ink: C.violetInk, tint: C.violetTint, spark: [3, 5, 4, 6, 5, 4, 4] },
  { label: "Blocked", value: "2", delta: "▲ 1", caption: "Waiting on DevOps", icon: Ban, c: C.red, ink: C.redInk, tint: C.redTint, spark: [0, 0, 1, 1, 1, 2, 2], alert: true },
  { label: "Done this sprint", value: "18", delta: "▲ 6", caption: "78% of committed pts", icon: TrendingUp, c: C.teal, ink: C.tealInk, tint: C.tealTint, spark: [2, 5, 7, 10, 12, 15, 18] },
];

function KpiRow() {
  return (
    <div className="relative -mt-11 grid grid-cols-5 gap-5 px-5">
      {KPIS.map((k) => (
        <div key={k.label} className="p-5" style={CARD}>
          <div className="flex items-center justify-between">
            <span className="flex h-10 w-10 items-center justify-center rounded-[14px]" style={{ background: k.tint, color: k.c }}>
              <k.icon className="h-5 w-5" strokeWidth={2} />
            </span>
            <Pill bg={k.tint} fg={k.ink}>{k.delta}</Pill>
          </div>
          <p className="mt-4 text-[13px] font-medium" style={{ color: C.ink2 }}>{k.label}</p>
          <p className="mt-0.5 text-[34px] font-bold leading-tight tracking-tight" style={{ ...NUM, color: k.alert ? "#C02B2E" : C.ink }}>{k.value}</p>
          <p className="text-[12px]" style={{ color: C.ink3 }}>{k.caption}</p>
          <div className="mt-3"><Spark color={k.c} pts={k.spark} /></div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------ Charts ------------------------------ */
function BurnUp() {
  const W = 640, H = 200;
  const actual = [0, 6, 12, 18, 24, 30, 42];
  const prev = [0, 4, 8, 13, 18, 24, 30, 34, 38, 42];
  const x = (i: number) => (i / 9) * W, y = (v: number) => H - (v / 62) * H;
  const line = (a: number[]) => a.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
  return (
    <div className="col-span-8 p-6" style={CARD}>
      <CardHead title="Sprint 24 burn-up" sub="Story points completed vs plan"
        right={<div className="text-right"><span className="text-[28px] font-bold" style={{ ...NUM, color: C.blue }}>42</span>
          <span className="text-[14px]" style={{ color: C.ink3 }}> / 62 pts</span>
          <div><Pill bg={C.tealTint} fg={C.tealInk}>12 pts ahead of Sprint 23</Pill></div></div>} />
      <svg viewBox={`0 0 ${W} ${H + 24}`} className="w-full">
        <defs><linearGradient id="bu" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={C.blue} stopOpacity=".22" /><stop offset="1" stopColor={C.blue} stopOpacity="0" /></linearGradient></defs>
        {[0, 1, 2, 3].map((g) => <line key={g} x1="0" x2={W} y1={(g * H) / 3} y2={(g * H) / 3} stroke={C.line} />)}
        <line x1="0" y1={H} x2={W} y2={y(62)} stroke="#B6BDC9" strokeDasharray="5 5" strokeWidth="1.5" />
        <path d={line(prev)} fill="none" stroke={C.amber} strokeDasharray="6 5" strokeWidth="2" />
        <path d={`${line(actual)} L${x(6)},${H} L0,${H} Z`} fill="url(#bu)" />
        <path d={line(actual)} fill="none" stroke={C.blue} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={x(6)} cy={y(42)} r="6" fill="#fff" stroke={C.blue} strokeWidth="3" />
        <g transform={`translate(${x(6) - 56},${y(42) - 44})`}><rect width="112" height="28" rx="14" fill={C.navy} />
          <text x="56" y="18.5" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="600">D7 · 42 pts (+6)</text></g>
        {Array.from({ length: 10 }).map((_, i) => (
          <text key={i} x={Math.min(Math.max(x(i), 10), W - 12)} y={H + 18} textAnchor="middle" fontSize="11" fill={i === 6 ? C.blue : C.ink3} fontWeight={i === 6 ? 700 : 500}>D{i + 1}</text>
        ))}
      </svg>
      <div className="mt-3 flex items-center gap-5 text-[12px]" style={{ color: C.ink2 }}>
        {[["Actual", C.blue, false], ["Sprint 23", C.amber, true], ["Ideal", "#B6BDC9", true]].map(([l, c, dash]) => (
          <span key={l as string} className="flex items-center gap-2"><span className="h-[3px] w-5 rounded-full" style={{ background: dash ? `repeating-linear-gradient(90deg,${c} 0 5px,transparent 5px 8px)` : (c as string) }} />{l as string}</span>
        ))}
        <span className="ml-auto font-medium" style={{ color: C.blueInk }}>3 days remaining</span>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-4 p-4" style={{ background: C.well, borderRadius: 20 }}>
        {[["Stories", 24, 57, C.blue], ["Tasks", 12, 28, C.violet], ["Bugs", 6, 15, C.red]].map(([l, p, pct, c]) => (
          <div key={l as string}>
            <div className="flex justify-between text-[13px]"><span style={{ color: C.ink2 }}>{l}</span><b style={{ ...NUM, color: C.ink }}>{p} pts · {pct}%</b></div>
            <div className="mt-2 h-2 rounded-full" style={{ background: "#E6EAF1" }}><div className="h-2 rounded-full" style={{ width: `${pct}%`, background: c as string }} /></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SprintShare() {
  const r = 62, cir = 2 * Math.PI * r, pct = 0.69;
  return (
    <div className="col-span-4 flex flex-col p-6" style={CARD}>
      <CardHead title="Your sprint share" sub="Allocation vs capacity" />
      <div className="relative mx-auto my-1 h-[160px] w-[160px]">
        <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
          <circle cx="80" cy="80" r={r} fill="none" stroke={C.tealTint} strokeWidth="14" />
          <circle cx="80" cy="80" r={r} fill="none" stroke={C.teal} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${cir * pct} ${cir}`} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[34px] font-bold" style={{ ...NUM, color: C.ink }}>69%</span>
          <span className="text-[12px]" style={{ color: C.ink3 }}>18 of 26 pts</span>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {[["Remaining", "8 pts"], ["Days left", "4 days"]].map(([l, v]) => (
          <div key={l} className="rounded-[18px] px-4 py-2.5" style={{ background: C.canvas }}>
            <p className="text-[12px]" style={{ color: C.ink3 }}>{l}</p><p className="text-[16px] font-semibold" style={{ ...NUM, color: C.ink }}>{v}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-3 rounded-[20px] p-4" style={{ background: C.violetTint }}>
        <Sparkles className="mt-0.5 h-5 w-5 flex-shrink-0" style={{ color: C.violet }} />
        <div className="text-[13px]" style={{ color: C.ink2 }}>Scope grew <b style={{ color: C.ink }}>18%</b> since planning — 3 issues added Wednesday.
          <a className="mt-1 flex items-center gap-0.5 font-semibold" style={{ color: C.violetInk }}>Review added issues <ChevronRight className="h-4 w-4" /></a></div>
      </div>
    </div>
  );
}

/* ------------------------------ Work -------------------------------- */
const STATUS: Record<string, [string, string]> = {
  "In progress": [C.blueTint, C.blueInk], "In review": [C.violetTint, C.violetInk], Blocked: [C.redTint, C.redInk], "To do": ["#F1F4F9", C.ink2],
};
const PRIO: Record<string, string> = { Urgent: C.red, High: C.amber, Medium: "#8A93A6", Low: "#8A93A6" };
const ROWS: [typeof Bug, string, string, string, string, string, number][] = [
  [BookMarked, "EAG-1423", "Implement JWT session refresh", "Platform Core", "In progress", "High", 5],
  [Bug, "EAG-1398", "DB connection pool timeout in staging", "Platform Core", "Blocked", "Urgent", 8],
  [CheckCircle2, "EAG-1415", "Refactor auth token refresh middleware", "Platform Core", "In review", "Medium", 3],
  [BookMarked, "EAG-1402", "Bi-directional offline sync", "Mobile Redesign", "In progress", "High", 5],
  [CheckCircle2, "EAG-1380", "Update OAuth scopes documentation", "Platform Core", "To do", "Low", 2],
  [BookMarked, "EAG-1440", "Configure canary metrics in rollout", "Platform Core", "In progress", "Medium", 3],
];

function MyWork() {
  return (
    <div className="col-span-8 p-6" style={CARD}>
      <div className="mb-4 flex items-center gap-4">
        <h3 className="text-[17px] font-semibold" style={{ color: C.ink }}>My work</h3>
        <div className="flex h-9 items-center rounded-full p-1" style={{ background: "#F1F4F9" }}>
          {["Assigned 12", "Created 7", "Mentioned 3"].map((t, i) => (
            <span key={t} className="flex h-7 items-center whitespace-nowrap rounded-full px-3 text-[13px] font-medium"
              style={i === 0 ? { background: "#fff", color: C.ink, boxShadow: "0 1px 3px rgba(15,40,80,.12)" } : { color: C.ink3 }}>{t}</span>
          ))}
        </div>
        <a className="ml-auto flex items-center text-[13px] font-semibold" style={{ color: C.blueInk }}>View all <ChevronRight className="h-4 w-4" /></a>
      </div>
      <table className="w-full table-fixed text-[13px]">
        <colgroup><col className="w-[110px]" /><col /><col className="w-[140px]" /><col className="w-[118px]" /><col className="w-[92px]" /><col className="w-[44px]" /></colgroup>
        <thead><tr className="text-left text-[11px] font-semibold uppercase tracking-[0.06em]" style={{ color: C.ink3 }}>
          <th className="pb-2 pl-2">Key</th><th className="pb-2">Title</th><th className="pb-2">Project</th><th className="pb-2">Status</th><th className="pb-2">Priority</th><th className="pb-2 text-right">Pts</th></tr></thead>
        <tbody>
          {ROWS.map(([I, key, title, proj, st, pr, pts]) => (
            <tr key={key} className="h-[52px]" style={{ borderTop: `1px solid ${C.line}` }}>
              <td className="whitespace-nowrap pl-2"><span className="flex items-center gap-2"><I className="h-4 w-4" style={{ color: st === "Blocked" ? C.red : C.ink3 }} />
                <span className="font-mono text-[12px] font-semibold" style={{ color: C.blueInk }}>{key}</span></span></td>
              <td className="truncate pr-4 font-medium" style={{ color: C.ink }}>{title}</td>
              <td className="truncate" style={{ color: C.ink2 }}>{proj}</td>
              <td><Pill bg={STATUS[st][0]} fg={STATUS[st][1]}>{st}</Pill></td>
              <td className="whitespace-nowrap"><span className="flex items-center gap-1.5" style={{ color: C.ink2 }}><span className="h-2 w-2 rounded-full" style={{ background: PRIO[pr] }} />{pr}</span></td>
              <td className="pr-2 text-right font-semibold" style={{ ...NUM, color: C.ink }}>{pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex items-center justify-between pt-3 text-[13px]" style={{ borderTop: `1px solid ${C.line}`, color: C.ink3 }}>
        <span>Showing 6 of 12</span><span style={NUM}>26 pts assigned · 8 in progress</span>
      </div>
    </div>
  );
}

function Attention() {
  const items: [typeof Ban, string, string, string, string, string][] = [
    [Ban, C.red, "EAG-1398", "2h ago", "DB connection pool timeout", "Waiting on DevOps infrastructure"],
    [GitPullRequest, C.violet, "EAG-1415", "4h ago", "Refactor auth token refresh", "PR #482 review requested by Sarah"],
    [AlertTriangle, C.amber, "EAG-1380", "1d overdue", "Update OAuth scopes doc", "Targeted for sprint halfway mark"],
    [AtSign, C.blue, "EAG-1430", "3h ago", "Sprint 25 capacity notes", "Elena mentioned you in a comment"],
  ];
  return (
    <div className="col-span-4 p-6" style={CARD}>
      <CardHead title="Needs attention" right={<Pill bg={C.redTint} fg={C.redInk}>4 items</Pill>} />
      <div className="space-y-2.5">
        {items.map(([I, c, key, when, title, sub]) => (
          <div key={key} className="flex gap-3 rounded-[18px] p-3" style={{ border: `1px solid ${C.line}` }}>
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[12px]" style={{ background: `${c}1A`, color: c }}><I className="h-[18px] w-[18px]" /></span>
            <div className="min-w-0 flex-1">
              <div className="flex justify-between text-[11px]"><span className="font-mono font-semibold" style={{ color: C.blueInk }}>{key}</span>
                <span style={{ color: when.includes("overdue") ? C.redInk : C.ink3, fontWeight: when.includes("overdue") ? 600 : 400 }}>{when}</span></div>
              <p className="truncate text-[13px] font-semibold" style={{ color: C.ink }}>{title}</p>
              <p className="truncate text-[12px]" style={{ color: C.ink3 }}>{sub}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------ Projects + time --------------------- */
const MS: Record<string, string> = { "Platform Core": "Auth GA, 18 Nov", "Mobile Redesign": "Beta, 26 Nov", "Cloud Analytics": "Dashboards v2, 20 Nov", "Design System v2": "Tokens freeze, 2 Dec" };
function Projects() {
  const ps: [string, string, string, string, number, number][] = [
    ["Platform Core", "PC", C.blue, "AY", 14, 78], ["Mobile Redesign", "MR", C.violet, "SM", 9, 54],
    ["Cloud Analytics", "CA", C.teal, "DK", 6, 92], ["Design System v2", "DS", C.amber, "RL", 3, 40],
  ];
  return (
    <div className="col-span-8 p-6" style={CARD}>
      <CardHead title="Starred projects" sub="Sprint 24 delivery progress" right={<a className="flex items-center text-[13px] font-semibold" style={{ color: C.blueInk }}>View all 8 <ChevronRight className="h-4 w-4" /></a>} />
      <div className="grid grid-cols-2 gap-4">
        {ps.map(([n, ini, c, lead, open, pct]) => (
          <div key={n} className="rounded-[20px] p-4" style={{ border: `1px solid ${C.line}` }}>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-[12px] text-[13px] font-bold text-white" style={{ background: c }}>{ini}</span>
              <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-semibold" style={{ color: C.ink }}>{n}</p>
                <p className="text-[12px]" style={{ color: C.ink3 }}>Lead {lead} · {open} open issues</p></div>
              <Star className="h-[18px] w-[18px]" style={{ color: C.amber, fill: C.amber }} />
            </div>
            <div className="mt-4 flex justify-between text-[12px]"><span style={{ color: C.ink2 }}>Sprint velocity</span><b style={{ ...NUM, color: C.ink }}>{pct}%</b></div>
            <div className="mt-1.5 h-2 rounded-full" style={{ background: C.line }}><div className="h-2 rounded-full" style={{ width: `${pct}%`, background: c }} /></div>
            <p className="mt-3 flex items-center gap-1.5 text-[12px]" style={{ color: C.ink3 }}><CalendarDays className="h-3.5 w-3.5" /> Next milestone · {MS[n]}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function WeekTime() {
  const days = [["M", 92], ["T", 100], ["W", 80], ["T", 110], ["F", 46, true], ["S", 6], ["S", 6]] as const;
  return (
    <div className="col-span-4 flex flex-col p-6" style={CARD}>
      <CardHead title="This week's time" right={<Pill bg={C.amberTint} fg={C.amberInk}>Draft · due Fri 6 PM</Pill>} />
      <p><span className="text-[30px] font-bold tracking-tight" style={{ ...NUM, color: C.ink }}>34h 30m</span><span className="text-[14px]" style={{ color: C.ink3 }}> / 40h</span></p>
      <div className="mt-8 flex h-[110px] items-end justify-between px-3">
        {days.map(([d, h, today], i) => (
          <div key={i} className="relative flex flex-col items-center">
            {today ? (<>
              <span className="absolute -top-[30px] left-1/2 flex -translate-x-1/2 flex-col items-center">
                <span className="whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none text-white" style={{ background: C.navy }}>3h 30m so far</span>
                <span className="h-0 w-0 border-x-4 border-t-4 border-x-transparent" style={{ borderTopColor: C.navy }} />
              </span>
              <div className="flex w-3.5 items-end rounded-full" style={{ height: 110, background: "#E3EEFB" }}><div className="w-3.5 rounded-full" style={{ height: h, background: C.blue }} /></div>
            </>) : <div className="w-3.5 rounded-full" style={{ height: h, background: h > 10 ? "#D2D6DB" : "#E5E7EB" }} />}
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between px-3 text-[11px] font-medium" style={{ color: C.ink3 }}>
        {days.map(([d, , today], i) => <span key={i} className="w-3.5 text-center" style={today ? { color: C.blue, fontWeight: 700 } : undefined}>{d}</span>)}
      </div>
      <div className="mt-5 space-y-2">
        {[["Billable", "26h 00m", C.blue], ["Non-billable", "8h 30m", "#9AA4B2"]].map(([l, v, c]) => (
          <div key={l} className="flex items-center justify-between rounded-full px-4 py-2 text-[13px]" style={{ background: C.canvas }}>
            <span className="flex items-center gap-2" style={{ color: C.ink2 }}><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{l}</span>
            <b style={{ ...NUM, color: C.ink }}>{v}</b>
          </div>
        ))}
      </div>
      <button className="mt-auto flex h-10 w-full items-center justify-center gap-1 rounded-full pt-0 text-[14px] font-semibold" style={{ background: C.blueTint, color: C.blueInk, marginTop: 16 }}>Open my timesheet <ChevronRight className="h-4 w-4" /></button>
    </div>
  );
}

/* ------------------------------ Activity + agenda ------------------- */
function Activity() {
  const items: [string, string, ReactNode, string | null, string][] = [
    ["SM", C.violet, <>reviewed a pull request for <Key k="EAG-1415" /> in Platform Core</>, "The token refresh logic handles clock drift gracefully. Approved with minor comments on the Redis TTL fallback.", "25m ago"],
    ["DK", C.teal, <>attached performance logs to <Key k="EAG-1398" /></>, "Identified socket leak on RDS replica pool. DevOps provisioned patch v2.4.1 to staging.", "1h ago"],
    ["ER", C.amber, <>moved <Key k="EAG-1430" /> to <Pill bg={C.violetTint} fg={C.violetInk}>Ready for review</Pill></>, null, "3h ago"],
    ["AY", C.blue, <>logged <b style={{ color: C.ink }}>3h 30m</b> on <Key k="EAG-1423" /></>, "Session refresh: rotated keys, added sliding expiry and integration tests.", "5h ago"],
  ];
  const names: Record<string, string> = { SM: "Sarah Miller", DK: "Devon Kim", ER: "Elena Rostova", AY: "You" };
  return (
    <div className="col-span-8 p-6" style={CARD}>
      <CardHead title="Recent activity" sub="Across your active projects" />
      <div className="space-y-5">
        {items.map(([ini, c, what, quote, when]) => (
          <div key={ini} className="flex gap-3">
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-[12px] font-semibold text-white" style={{ background: c }}>{ini}</span>
            <div className="min-w-0 flex-1 text-[14px]" style={{ color: C.ink2 }}>
              <p className="flex flex-wrap items-center gap-1"><b style={{ color: C.ink }}>{names[ini]}</b> {what}<span className="ml-auto text-[12px]" style={{ color: C.ink3 }}>{when}</span></p>
              {quote && <p className="mt-2 rounded-[16px] px-4 py-3 text-[13px]" style={{ background: C.well, color: C.ink2 }}>{quote}</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
function Key({ k }: { k: string }) {
  return <span className="rounded-md px-1.5 font-mono text-[12px] font-semibold" style={{ background: C.blueTint, color: C.blueInk }}>{k}</span>;
}

function Agenda() {
  const ev: [string, string, string, string][] = [
    ["09:30 – 10:00", "Platform Core daily standup", "Google Meet · 8 attendees", C.blue],
    ["11:00 – 12:00", "Sprint 24 mid-flight review", "War Room 4B", C.violet],
    ["14:30 – 15:15", "Architecture sync: auth migration", "Edge Infra WG", C.teal],
    ["16:30 – 17:00", "1:1 with engineering director", "Quarterly progress", C.amber],
  ];
  return (
    <div className="col-span-4 flex flex-col p-6" style={CARD}>
      <CardHead title="Today's agenda" right={<span className="text-[13px] font-semibold" style={{ color: C.blueInk }}>Fri, 13 Nov</span>} />
      <div className="space-y-2.5">
        {ev.map(([t, n, s, c]) => (
          <div key={n} className="rounded-[18px] p-3.5" style={{ background: C.well }}>
            <p className="flex items-center gap-2 text-[12px] font-semibold" style={{ ...NUM, color: c }}><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{t}</p>
            <p className="mt-1 text-[14px] font-semibold" style={{ color: C.ink }}>{n}</p>
            <p className="text-[12px]" style={{ color: C.ink3 }}>{s}</p>
          </div>
        ))}
      </div>
      <button className="mt-4 flex h-10 items-center justify-center gap-1.5 rounded-full text-[14px] font-semibold" style={{ background: C.blueTint, color: C.blueInk }}><Plus className="h-4 w-4" /> Schedule ceremony</button>
    </div>
  );
}

/* ------------------------------ Page -------------------------------- */
export function HomeV4() {
  return (
    <div className="min-h-screen" style={{ background: C.canvas, fontFamily: '"Google Sans Flex","Google Sans",Roboto,system-ui,sans-serif' }}>
      <div className="flex"><Sidebar />
      <div className="min-w-0 flex-1">
        <TopBar />
        <main className="space-y-6 px-8 pb-10 pt-6">
          <div><Hero /><KpiRow /></div>
          <div className="grid grid-cols-12 gap-6"><BurnUp /><SprintShare /></div>
          <div className="grid grid-cols-12 gap-6"><MyWork /><Attention /></div>
          <div className="grid grid-cols-12 gap-6"><Projects /><WeekTime /></div>
          <div className="grid grid-cols-12 gap-6"><Activity /><Agenda /></div>
        </main>
      </div></div>
    </div>
  );
}
