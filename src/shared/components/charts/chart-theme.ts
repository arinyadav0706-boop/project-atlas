// Bridges our CSS custom properties into ECharts (ADR-0036 rule 4).
//
// ECharts draws to a canvas, so it cannot see Tailwind classes — every colour
// has to be resolved to a concrete value at runtime. Reading the tokens off the
// document (rather than hard-coding hex) is what keeps a theme swap, dark mode
// and a white-label deployment working.

export interface ChartTheme {
  foreground: string;
  muted: string;
  border: string;
  surface: string;
  accent: string;
  /** The darker blue that carries words, and its tint (Stitch 16's "Latest" tag). */
  accentInk: string;
  accentTint: string;
  success: string;
  warning: string;
  danger: string;
  /** To do, ideal lines, "everything else". */
  neutral: string;
  /** Issues in review. */
  review: string;
  /** Categorical series order, used when a chart does not name its tones. */
  palette: string[];
}

/**
 * Normalise a CSS colour into a form ECharts can *parse*, not merely paint.
 *
 * This distinction is the whole point of this function, and getting it wrong
 * produced a real bug: canvas `fillStyle` is parsed by the browser, which
 * accepts modern space-separated `hsl(217 91% 55%)` — so base fills rendered
 * perfectly. But ECharts derives hover/emphasis colours in JavaScript via
 * zrender's own parser, which only understands the legacy comma syntax. It
 * returned undefined, and `lift()` has no else-branch, so the emphasis fill
 * became undefined and **the hovered bar vanished**. Correct at rest, invisible
 * on interaction, with no error anywhere.
 *
 * So: always emit comma-separated. `chart-theme.test.ts` asserts every token
 * survives ECharts' real parser.
 */
export function normalizeColor(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (value.startsWith("#")) return value;

  const fn = value.match(/^(hsla?|rgba?)\(([^)]*)\)$/i);
  if (fn) {
    const name = fn[1]!.toLowerCase();
    const inner = fn[2]!.trim();
    if (inner.includes(",")) return value; // already legacy syntax
    return `${withAlphaName(name, splitModern(inner))}(${splitModern(inner).join(", ")})`;
  }

  // A bare Tailwind token triple: "217 91% 55%" (optionally "… / 50%").
  const parts = splitModern(value);
  if (parts.length < 3) return null;
  return `${withAlphaName("hsl", parts)}(${parts.join(", ")})`;
}

// Modern CSS separates channels with spaces and alpha with a slash.
function splitModern(inner: string): string[] {
  return inner.split(/\s*\/\s*|\s+/).filter(Boolean);
}

function withAlphaName(name: string, parts: string[]): string {
  const base = name.replace(/a$/, "");
  return parts.length >= 4 ? `${base}a` : base;
}

// Tokens are stored as bare HSL triples ("217 91% 55%") so Tailwind can apply
// opacity; ECharts needs a complete colour function.
function readToken(styles: CSSStyleDeclaration, name: string, fallback: string): string {
  return normalizeColor(styles.getPropertyValue(name)) ?? fallback;
}

// Used during SSR and before the document is available. Mirrors the light
// theme in globals.css; the real values replace these on mount. Comma syntax
// here too — see `normalizeColor`.
export const FALLBACK_CHART_THEME: ChartTheme = {
  foreground: "hsl(222.9, 24.1%, 5.7%)",
  muted: "hsl(217.9, 9.1%, 41%)",
  border: "hsl(216, 12.2%, 92%)",
  surface: "hsl(0, 0%, 100%)",
  accent: "hsl(212.3, 69.8%, 52%)",
  accentInk: "hsl(213.3, 71.2%, 42.2%)",
  accentTint: "hsl(211.6, 82.6%, 95.5%)",
  success: "hsl(130.8, 50.4%, 50.2%)",
  warning: "hsl(35.3, 77.8%, 54.1%)",
  danger: "hsl(1, 72.6%, 67.1%)",
  neutral: "hsl(210, 10.8%, 71%)",
  review: "hsl(255.2, 86.2%, 63.1%)",
  palette: [
    "hsl(212.3, 69.8%, 52%)",
    "hsl(24, 94.5%, 49.8%)",
    "hsl(255.2, 86.2%, 63.1%)",
    "hsl(130.8, 50.4%, 50.2%)",
    "hsl(339, 75.8%, 59.4%)",
    "hsl(187.4, 80.2%, 41.6%)",
  ],
};

/** Series order for a chart that doesn't name its tones (DESIGN.md, Category colours). */
const CATEGORY_TOKENS = [
  "--cat-blue",
  "--cat-orange",
  "--cat-violet",
  "--cat-green",
  "--cat-pink",
  "--cat-cyan",
];

export function resolveChartTheme(element?: HTMLElement): ChartTheme {
  if (typeof window === "undefined") return FALLBACK_CHART_THEME;
  const styles = window.getComputedStyle(element ?? document.documentElement);
  const fallback = FALLBACK_CHART_THEME;
  return {
    foreground: readToken(styles, "--foreground", fallback.foreground),
    muted: readToken(styles, "--muted-foreground", fallback.muted),
    border: readToken(styles, "--border", fallback.border),
    surface: readToken(styles, "--surface", fallback.surface),
    // `brand`, not `accent`: accent is the darker blue that carries words.
    accent: readToken(styles, "--brand", fallback.accent),
    accentInk: readToken(styles, "--accent", fallback.accentInk),
    accentTint: readToken(styles, "--accent-tint", fallback.accentTint),
    success: readToken(styles, "--success", fallback.success),
    warning: readToken(styles, "--warning", fallback.warning),
    danger: readToken(styles, "--danger", fallback.danger),
    neutral: readToken(styles, "--neutral", fallback.neutral),
    review: readToken(styles, "--cat-violet", fallback.review),
    palette: CATEGORY_TOKENS.map((name, i) => readToken(styles, name, fallback.palette[i]!)),
  };
}

// Semantic tones (docs/05_UI/03_Data_Visualisation.md §6) resolved against the
// live theme. One meaning per colour, product-wide.
export type ChartTone = "accent" | "success" | "warning" | "danger" | "neutral" | "review";

export function toneColor(theme: ChartTheme, tone: ChartTone): string {
  switch (tone) {
    case "success":
      return theme.success;
    case "warning":
      return theme.warning;
    case "danger":
      return theme.danger;
    case "neutral":
      return theme.neutral;
    case "review":
      return theme.review;
    case "accent":
    default:
      return theme.accent;
  }
}

/**
 * The same colour at a lower opacity, for gradients and tints. Takes the
 * comma forms `normalizeColor` emits (and hex), so ECharts can parse the
 * result as well as the browser.
 */
export function fade(color: string, alpha: number): string {
  const hsl = color.match(/^hsla?\(\s*([^,]+),\s*([^,]+),\s*([^,)]+)/i);
  if (hsl) return `hsla(${hsl[1]}, ${hsl[2]}, ${hsl[3]}, ${alpha})`;
  const hex = color.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }
  return color;
}
