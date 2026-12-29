import type { CSSProperties, ReactNode } from "react";
import { MaterialSymbol, type MaterialSymbolName } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { cn } from "@/shared/lib/utils";

// The floating cards on the sign-in page (docs/05_UI/stitch/01-sign-in). A
// drawing, not data: every number here is made up, and screen readers skip it.
//
// The design is drawn at 600 x 520. `--u` is one of its pixels, worked out from
// the space there is, so the drawing keeps its proportions in a short window
// instead of being cut off. Every size below goes through `u()`.

const u = (px: number) => `calc(var(--u) * ${px})`;
const text = (px: number): CSSProperties => ({ fontSize: u(px), lineHeight: 1.45 });
const pad = (y: number, x: number): CSSProperties => ({ padding: `${u(y)} ${u(x)}` });

const BLUE = "#276ECA";
const INK = "#16181D";
const SOFT = "#555663";
const NAVY = "#0B2545";

const GLASS: CSSProperties = {
  background:
    "linear-gradient(135deg, rgba(255,255,255,0.25) 0%, rgba(255,255,255,0) 55%), rgba(255,255,255,0.84)",
  backdropFilter: "blur(22px) saturate(160%)",
  WebkitBackdropFilter: "blur(22px) saturate(160%)",
  border: "1px solid rgba(255,255,255,0.7)",
  boxShadow:
    "inset 0 1px 0 rgba(255,255,255,0.9), 0 2px 8px rgba(7,63,117,0.08), 0 16px 36px rgba(7,63,117,0.14)",
};

const PILL = {
  good: { background: "#E7F5EE", color: "#16794B" },
  // Stitch's #276ECA is 4.46:1 on this tint; nearest passing (UI-48).
  info: { background: "#EAF2FC", color: "#256CC8" },
  draft: { background: "#FDF3E3", color: "#9A5B0B" },
} as const;

// Stitch varies each pill: weight, side padding, and a full or 4px radius.
const WEIGHT = { medium: "font-medium", semibold: "font-semibold", bold: "font-bold" } as const;

function Pill({
  tone,
  size = 9.5,
  weight = "semibold",
  x = 6,
  y = 0.5,
  square = false,
  children,
}: {
  tone: keyof typeof PILL;
  size?: number;
  weight?: keyof typeof WEIGHT;
  x?: number;
  y?: number;
  square?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={cn("shrink-0 whitespace-nowrap", WEIGHT[weight], !square && "rounded-full")}
      style={{ ...text(size), ...pad(y, x), ...PILL[tone], ...(square && { borderRadius: u(4) }) }}
    >
      {children}
    </span>
  );
}

/** One card: where it sits, how far it tilts, and how it drifts. */
function Floating({
  left,
  top,
  width,
  tilt,
  drift,
  seconds,
  delay,
  front = false,
  children,
}: {
  left: number;
  top: number;
  width?: number;
  tilt: number;
  drift: number;
  seconds: number;
  delay: number;
  front?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("absolute motion-safe:animate-float", front && "z-10")}
      style={
        {
          left: u(left),
          top: u(top),
          width: width && u(width),
          rotate: `${tilt}deg`,
          "--float": u(drift),
          animationDuration: `${seconds}s`,
          animationDelay: `${delay}s`,
        } as CSSProperties
      }
    >
      {children}
    </div>
  );
}

function Face({
  initials,
  background,
  color,
  size = 9,
  border = 1,
}: {
  initials: string;
  background: string;
  color: string;
  size?: number;
  border?: number;
}) {
  return (
    <span
      className="flex items-center justify-center rounded-full border-white font-bold"
      style={{ ...text(size), width: u(20), height: u(20), borderWidth: border, background, color }}
    >
      {initials}
    </span>
  );
}

/** A Material icon at a design size, so it scales with the drawing. */
function Icon({ name, px }: { name: MaterialSymbolName; px: number }) {
  return (
    <span className="flex shrink-0" style={{ width: u(px), height: u(px) }}>
      <MaterialSymbol name={name} className="size-full" />
    </span>
  );
}

function SprintCard() {
  const tiles = [
    { label: "Velocity", value: "48 pts", tag: "+12%", tone: "good" },
    { label: "Cycle time", value: "2.4d", tag: "−0.6d", tone: "good" },
    { label: "Completed", value: "86%", tag: "Goal", tone: "info" },
    { label: "Blockers", value: "0", tag: "None", tone: "good" },
  ] as const;
  return (
    <div style={{ ...GLASS, ...pad(12, 12), borderRadius: u(24) }}>
      <div className="flex items-center justify-between" style={{ gap: u(4), paddingBottom: u(6) }}>
        <div className="flex min-w-0 items-center" style={{ gap: u(6) }}>
          <span
            className="shrink-0 rounded-full motion-safe:animate-pulse"
            style={{ width: u(8), height: u(8), background: BLUE }}
          />
          <span className="truncate whitespace-nowrap font-semibold tracking-tight" style={{ ...text(12), color: INK }}>
            Sprint 24 — Release Momentum
          </span>
          <Pill tone="good" weight="bold">
            On track
          </Pill>
        </div>
        <span className="flex shrink-0 -space-x-1.5">
          <Face initials="AM" background="#D6E3FF" color="#0055AA" />
          <Face initials="EK" background="#276ECA" color="#FFFFFF" />
          <Face initials="+4" background="#D9E3F3" color="#424752" />
        </span>
      </div>

      <div
        className="grid grid-cols-4 border-t border-slate-200/60 text-center"
        style={{ gap: u(6), ...pad(8, 0) }}
      >
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className="border border-[#E1EAF6]/90 bg-white/75"
            style={{ ...pad(6, 4), borderRadius: u(14) }}
          >
            <span className="block font-medium" style={{ ...text(9), color: SOFT }}>
              {tile.label}
            </span>
            <span className="block font-bold tabular-nums" style={{ ...text(11.5), color: INK, marginTop: u(2) }}>
              {tile.value}
            </span>
            <Pill tone={tile.tone} size={8.5} x={4} square>
              {tile.tag}
            </Pill>
          </div>
        ))}
      </div>

      <div className="border-t border-slate-200/60" style={{ paddingTop: u(4) }}>
        <div className="flex items-center justify-between">
          <span
            className="flex items-center font-semibold"
            style={{ ...text(9.5), gap: u(4), color: "#424752" }}
          >
            <span style={{ color: BLUE }}>
              <Icon name={ms.trending_up} px={12} />
            </span>
            Burn-up progression
          </span>
          <Pill tone="info" size={8.5} weight="bold" square>
            Target 52 pts
          </Pill>
        </div>
        <svg
          viewBox="0 0 310 64"
          preserveAspectRatio="none"
          className="block w-full overflow-visible"
          style={{ height: u(64) }}
        >
          <defs>
            <linearGradient id="sign-in-burnup" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#2F7EDA" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#2F7EDA" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          <line x1="0" y1="56" x2="310" y2="8" stroke="#CBD5E1" strokeDasharray="3,3" strokeWidth="1.5" />
          <path d="M0,58 Q75,52 155,34 T235,18 T310,10 L310,64 L0,64 Z" fill="url(#sign-in-burnup)" />
          <path
            d="M0,58 Q75,52 155,34 T235,18 T310,10"
            fill="none"
            stroke="#2F7EDA"
            strokeLinecap="round"
            strokeWidth="2.2"
          />
          <circle cx="235" cy="18" r="3.5" fill="#2F7EDA" stroke="#fff" strokeWidth="1.8" />
        </svg>
        <div
          className="flex justify-between font-medium"
          style={{ ...text(8.5), ...pad(0, 4), color: SOFT }}
        >
          {["W1 Kickoff", "W2 Alpha", "W3 Beta", "W4 Ship"].map((week) => (
            <span key={week}>{week}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function TimesheetCard() {
  const days = [
    { day: "M", height: 92 },
    { day: "T", height: 100 },
    { day: "W", height: 80 },
    { day: "T", height: 110 },
    { day: "F", height: 46, today: true },
    { day: "S", height: 6 },
    { day: "S", height: 6 },
  ];
  const rows = [
    { label: "Billable", value: "26h", dot: BLUE },
    { label: "Non-billable", value: "8h 30m", dot: "#9AA4B2" },
  ];
  return (
    <div style={{ ...GLASS, ...pad(12, 12), borderRadius: u(24) }}>
      <div className="flex items-start justify-between" style={{ paddingBottom: u(6) }}>
        <div style={{ color: SOFT }}>
          <span className="block font-semibold" style={{ ...text(13), lineHeight: 1.2, color: INK }}>
            My timesheet
          </span>
          <span className="block" style={{ ...text(11), lineHeight: 1.25 }}>
            This week
          </span>
          <span className="block tabular-nums" style={{ ...text(11), marginTop: u(3) }}>
            <span className="font-semibold" style={{ ...text(15), color: INK }}>
              34h 30m
            </span>{" "}
            / 40h
          </span>
        </div>
        <Pill tone="draft" size={10} weight="medium" x={8} y={2}>
          Draft
        </Pill>
      </div>

      <div className="border-t border-slate-200/60" style={{ paddingTop: u(26) }}>
        <div className="flex items-end justify-between" style={{ height: u(110), ...pad(0, 2) }}>
          {days.map(({ day, height, today }, i) => (
            <div
              key={`${day}${i}`}
              className="relative flex items-end rounded-full"
              style={{
                width: u(12),
                height: today ? u(110) : undefined,
                background: today ? "#E3EEFB" : undefined,
              }}
            >
              {today && (
                <span
                  className="absolute left-1/2 flex -translate-x-1/2 flex-col items-center"
                  style={{ top: u(-24) }}
                >
                  <span
                    className="whitespace-nowrap rounded-full font-semibold text-white"
                    style={{ ...text(10), lineHeight: 1, ...pad(2, 8), background: NAVY }}
                  >
                    3h 30m so far
                  </span>
                  <span
                    className="h-0 w-0 border-x-4 border-t-4 border-x-transparent"
                    style={{ borderTopColor: NAVY }}
                  />
                </span>
              )}
              <span
                className="block w-full rounded-full"
                style={{
                  height: u(height),
                  background: today ? BLUE : height > 10 ? "#D2D6DB" : "#E5E7EB",
                }}
              />
            </div>
          ))}
        </div>
        <div
          className="flex justify-between font-medium"
          style={{ ...text(10), ...pad(4, 2), color: SOFT }}
        >
          {days.map(({ day, today }, i) => (
            <span
              key={`${day}${i}`}
              className={cn("text-center", today && "font-semibold")}
              style={{ width: u(12), color: today ? BLUE : undefined }}
            >
              {day}
            </span>
          ))}
        </div>
      </div>

      <div className="grid border-t border-slate-200/60" style={{ gap: u(4), paddingTop: u(6) }}>
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between bg-white/75"
            style={{ ...text(11), ...pad(4, 8), borderRadius: u(12), color: SOFT }}
          >
            <span className="flex items-center whitespace-nowrap" style={{ gap: u(6) }}>
              <span className="rounded-full" style={{ width: u(8), height: u(8), background: row.dot }} />
              {row.label}
            </span>
            <span className="font-semibold tabular-nums" style={{ color: INK }}>
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BrandScene({ className }: { className?: string }) {
  return (
    <div className={cn("[container-type:size]", className)} aria-hidden>
      <div
        className="relative h-full w-full"
        style={{ "--u": "min(100cqh / 520, 100cqw / 600, 1.25px)" } as CSSProperties}
      >
        <Floating left={16} top={12} tilt={-2} drift={7} seconds={8.5} delay={0.8}>
          <div
            className="flex items-center"
            style={{ ...GLASS, ...pad(8, 14), gap: u(12), borderRadius: u(16) }}
          >
            <span
              className="flex items-center justify-center text-white"
              style={{ width: u(28), height: u(28), borderRadius: u(12), background: BLUE }}
            >
              <Icon name={ms.check} px={16} />
            </span>
            <div>
              <span
                className="block whitespace-nowrap font-semibold uppercase tracking-wider"
                style={{ ...text(9.5), color: SOFT }}
              >
                Done this sprint
              </span>
              <span className="flex items-center" style={{ gap: u(6) }}>
                <span
                  className="font-bold tabular-nums"
                  style={{ ...text(17), lineHeight: 1, color: INK }}
                >
                  18
                </span>
                <Pill tone="good">▲ 6</Pill>
              </span>
            </div>
          </div>
        </Floating>

        <Floating left={230} top={26} tilt={2} drift={7} seconds={8.2} delay={0.2}>
          <div
            className="flex items-center rounded-full"
            style={{ ...GLASS, ...pad(6, 14), gap: u(8) }}
          >
            <span
              className="rounded-full motion-safe:animate-pulse"
              style={{ width: u(10), height: u(10), background: "#E8706E" }}
            />
            <span className="whitespace-nowrap font-semibold" style={{ ...text(11.5), color: INK }}>
              Needs attention · <span style={{ color: "#C2413F" }}>2 blocked</span>
            </span>
          </div>
        </Floating>

        <Floating left={20} top={92} width={336} tilt={-1.5} drift={-8} seconds={7.5} delay={0}>
          <SprintCard />
        </Floating>

        <Floating left={382} top={72} width={202} tilt={2.5} drift={-8} seconds={7.8} delay={1.6}>
          <TimesheetCard />
        </Floating>

        <Floating left={232} top={396} width={240} tilt={-1} drift={-7} seconds={6.8} delay={1.2} front>
          <div style={{ ...GLASS, ...pad(12, 12), borderRadius: u(24) }}>
            <div className="flex items-center justify-between" style={{ paddingBottom: u(6) }}>
              <span className="flex items-center" style={{ gap: u(6) }}>
                <span
                  className="rounded bg-[#EFF6FF] font-mono font-bold"
                  style={{ ...text(9.5), ...pad(0, 6), color: BLUE }}
                >
                  EAG-1423
                </span>
                <Pill tone="info" x={8}>
                  In progress
                </Pill>
              </span>
              <Face initials="AM" background="#D6E3FF" color="#0055AA" size={9.5} />
            </div>
            <span className="block font-semibold" style={{ ...text(11.5), color: INK }}>
              Fix login redirect
            </span>
            <div
              className="flex items-center justify-between font-medium"
              style={{ ...text(9.5), paddingTop: u(8), color: SOFT }}
            >
              <span className="flex items-center" style={{ gap: u(4) }}>
                <Icon name={ms.schedule} px={12} />
                2h left
              </span>
              <Pill tone="good" square>
                Sprint 24
              </Pill>
            </div>
          </div>
        </Floating>

        <Floating left={24} top={410} tilt={1.5} drift={6} seconds={9} delay={0.4}>
          <div
            className="flex items-center rounded-full"
            style={{ ...GLASS, gap: u(8), padding: `${u(6)} ${u(12)} ${u(6)} ${u(8)}` }}
          >
            <span className="flex -space-x-1.5">
              <Face initials="EK" background="#276ECA" color="#FFFFFF" size={9.5} border={2} />
              <Face initials="TS" background="#D6E3FF" color="#0055AA" size={9.5} border={2} />
              <Face initials="+6" background="#D9E3F3" color="#424752" size={9.5} border={2} />
            </span>
            <span
              className="rounded-full motion-safe:animate-pulse"
              style={{ width: u(8), height: u(8), background: "#16794B" }}
            />
            <span className="whitespace-nowrap font-semibold" style={{ ...text(11.5), color: INK }}>
              Platform team · 8
            </span>
          </div>
        </Floating>
      </div>
    </div>
  );
}
