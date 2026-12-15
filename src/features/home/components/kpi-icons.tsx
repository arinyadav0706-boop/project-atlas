import type { CSSProperties } from "react";

// Stitch 02's duotone KPI glyphs, redrawn in currentColor so they follow the
// category tokens (and dark mode) instead of the screen's sample hex: the pale
// half is the same colour at 35%.

export type KpiGlyph = "open" | "due" | "progress" | "blocked" | "completed";
export type KpiTone = "blue" | "orange" | "violet" | "pink" | "green";

const PALE = { fill: "currentColor", fillOpacity: 0.35 } as const;

function Glyph({ glyph }: { glyph: KpiGlyph }) {
  switch (glyph) {
    case "open":
      return (
        <>
          <rect {...PALE} height="13" rx="4" width="17" x="3.5" y="7" />
          <rect fill="currentColor" height="7" rx="2.5" width="11" x="6.5" y="3.5" />
          <path
            d="M3.5 13.5h4.4c.4 0 .7.2.9.5l.6 1c.2.3.5.5.9.5h3.4c.4 0 .7-.2.9-.5l.6-1c.2-.3.5-.5.9-.5h4.4"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="1.9"
          />
        </>
      );
    case "due":
      return (
        <>
          <rect {...PALE} height="15.5" rx="4" width="17" x="3.5" y="5" />
          <path d="M3.5 9a4 4 0 0 1 4-4h9a4 4 0 0 1 4 4v1.2h-17z" fill="currentColor" />
          <rect fill="currentColor" height="4.4" rx="1.1" width="2.2" x="7.3" y="2.8" />
          <rect fill="currentColor" height="4.4" rx="1.1" width="2.2" x="14.5" y="2.8" />
          <circle cx="12" cy="15.2" fill="currentColor" r="2.6" />
        </>
      );
    case "progress":
      return (
        <>
          <circle {...PALE} cx="12" cy="12" r="9" />
          <path d="M12 3a9 9 0 0 1 7.8 13.5L12 12z" fill="currentColor" />
          <circle cx="12" cy="12" className="fill-white" r="3.2" />
          <circle cx="12" cy="12" fill="currentColor" r="1.4" />
        </>
      );
    case "blocked":
      return (
        <>
          <path
            {...PALE}
            d="M9 2.8h6c.6 0 1.1.2 1.5.6l4.1 4.1c.4.4.6.9.6 1.5v6c0 .6-.2 1.1-.6 1.5l-4.1 4.1c-.4.4-.9.6-1.5.6H9c-.6 0-1.1-.2-1.5-.6l-4.1-4.1c-.4-.4-.6-.9-.6-1.5V9c0-.6.2-1.1.6-1.5l4.1-4.1c.4-.4.9-.6 1.5-.6z"
          />
          <path
            fill="currentColor"
            d="M9.6 5h4.8c.5 0 .9.2 1.2.5l3.3 3.3c.3.3.5.7.5 1.2v4.8c0 .5-.2.9-.5 1.2l-3.3 3.3c-.3.3-.7.5-1.2.5H9.6c-.5 0-.9-.2-1.2-.5l-3.3-3.3c-.3-.3-.5-.7-.5-1.2V10c0-.5.2-.9.5-1.2l3.3-3.3c.3-.3.7-.5 1.2-.5z"
          />
          <rect className="fill-white" height="2.6" rx="1.3" width="8" x="8" y="10.8" />
        </>
      );
    case "completed":
      return (
        <>
          <circle {...PALE} cx="11" cy="13" r="8.5" />
          <circle cx="11" cy="13" fill="currentColor" r="6" />
          <path
            d="M8.2 13.1l2 2 3.8-4"
            fill="none"
            className="stroke-white"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2.2"
          />
          <path d="M19.2 2.6l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" className="fill-star" />
        </>
      );
  }
}

const INK: Record<KpiTone, string> = {
  blue: "text-cat-blue",
  orange: "text-cat-orange",
  violet: "text-cat-violet",
  pink: "text-cat-pink",
  green: "text-cat-green",
};

/** The 40px gradient tile: the tint deepening toward the bottom-right, as in Stitch. */
export function KpiIcon({ glyph, tone }: { glyph: KpiGlyph; tone: KpiTone }) {
  const style: CSSProperties = {
    background: `linear-gradient(135deg, hsl(var(--cat-${tone}-tint)), color-mix(in srgb, hsl(var(--cat-${tone})) 16%, hsl(var(--cat-${tone}-tint))))`,
  };
  return (
    <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${INK[tone]}`} style={style}>
      <svg height="24" width="24" viewBox="0 0 24 24">
        <Glyph glyph={glyph} />
      </svg>
    </span>
  );
}
