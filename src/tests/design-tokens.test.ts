import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import resolveConfig from "tailwindcss/resolveConfig";
import tailwindConfig from "../../tailwind.config";

// Backlog UX-2 — nothing fails when a component names a colour that does not
// exist.
//
// This test exists because of a real, shipped bug. There was no `--primary`
// token, and four components wrote their selected state as `border-primary` /
// `bg-primary` / `text-primary`. Tailwind silently drops an unknown utility,
// so those selected states rendered IDENTICALLY to unselected — including the
// API-token scope checkboxes, where a ticked box showed empty. It typechecked,
// it linted, it built, and it was wrong for months (UX-1).
//
// A colour utility that resolves to nothing is invisible in every automated
// check we had. So the check is here: every colour-like utility in the source
// must name a colour the Tailwind theme actually defines.
//
// Deliberately NOT an ESLint plugin: a plugin is more machinery for the same
// assertion, and this runs in the existing unit suite.

const theme = resolveConfig(tailwindConfig).theme;

/** Every colour name Tailwind will resolve, including nested keys like `accent-foreground`. */
function knownColours(): Set<string> {
  const names = new Set<string>();
  const walk = (value: unknown, prefix: string) => {
    if (typeof value === "string" || typeof value === "function") {
      names.add(prefix);
      return;
    }
    if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        if (key === "DEFAULT") names.add(prefix);
        else walk(child, prefix ? `${prefix}-${key}` : key);
      }
    }
  };
  walk(theme?.colors ?? {}, "");
  return names;
}

/**
 * The OTHER theme scales a prefix can legally name.
 *
 * Without this the guard flags `text-body` (a font size) and `ring-focus` (a
 * ring colour) — both of which resolve perfectly well. Read from the resolved
 * theme rather than listed by hand, so adding a scale key never means editing
 * this test.
 */
const SIBLING_SCALES: Record<string, string[]> = {
  bg: ["backgroundImage", "backgroundSize", "backgroundPosition", "backgroundColor"],
  text: ["fontSize", "textColor"],
  border: ["borderWidth", "borderColor", "borderRadius"],
  ring: ["ringWidth", "ringColor", "ringOffsetWidth"],
  divide: ["divideWidth", "divideColor"],
  fill: ["fill"],
  stroke: ["strokeWidth", "stroke"],
  outline: ["outlineWidth", "outlineColor", "outlineOffset"],
  placeholder: ["placeholderColor"],
  caret: ["caretColor"],
  accent: ["accentColor"],
  decoration: ["textDecorationThickness", "textDecorationColor"],
  shadow: ["boxShadow"],
};

function scaleKeys(prefix: string): Set<string> {
  const keys = new Set<string>();
  for (const scale of SIBLING_SCALES[prefix] ?? []) {
    const values = (theme as unknown as Record<string, unknown>)[scale];
    if (values && typeof values === "object") {
      for (const key of Object.keys(values)) keys.add(key);
    }
  }
  return keys;
}

/**
 * Utility prefixes that take a colour, paired with the non-colour KEYWORDS that
 * are also legal for them.
 *
 * Without the second half this flags `text-left` and `border-dashed`, which are
 * fine. Keywords only — theme-driven values are covered by `scaleKeys` above,
 * so this list does not need updating when a token is added.
 */
const COLOUR_PREFIXES: Record<string, RegExp> = {
  bg: /^(none|inherit|current|transparent|clip|origin|repeat|no|auto|cover|contain|center|top|bottom|left|right|fixed|local|scroll|gradient|opacity|blend)/,
  text: /^(xs|sm|base|lg|xl|[0-9]xl|left|right|center|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip|opacity|inherit|current|transparent|\[)/,
  border: /^(0|2|4|8|x|y|t|r|b|l|s|e|solid|dashed|dotted|double|hidden|none|collapse|separate|spacing|inherit|current|transparent|\[)/,
  ring: /^(0|1|2|4|8|inset|offset|opacity|inherit|current|transparent|\[)/,
  divide: /^(x|y|solid|dashed|dotted|double|none|reverse|opacity|inherit|current|transparent|\[)/,
  fill: /^(mode-|none|inherit|current|transparent|\[)/,
  stroke: /^(0|1|2|none|inherit|current|transparent|\[)/,
  outline: /^(0|1|2|4|8|none|dashed|dotted|double|hidden|offset|inherit|current|transparent|\[)/,
  placeholder: /^(opacity|inherit|current|transparent|\[)/,
  caret: /^(inherit|current|transparent|\[)/,
  accent: /^(auto|inherit|current|transparent|\[)/,
  decoration: /^(0|1|2|4|8|solid|double|dotted|dashed|wavy|auto|from-font|none|inherit|current|transparent|slice|clone|\[)/,
  shadow: /^(sm|md|lg|xl|2xl|inner|none|card|card-hover|pop|overlay|\[)/,
};

/** `hover:`, `dark:`, `lg:`, `group-hover:`, `data-[state=open]:` … */
const VARIANT = /^(?:[a-z0-9-]+:|\[[^\]]+\]:|(?:group|peer)(?:-[a-z-]+)?(?:\/[a-z0-9-]+)?:)+/;

interface Offence {
  file: string;
  utility: string;
  colour: string;
}

/** `node:fs`'s `globSync` is not in this @types/node, so: a nine-line walker. */
function sourceFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, found);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) found.push(full);
  }
  return found;
}

function scan(): Offence[] {
  const root = process.cwd();
  const files = sourceFiles(join(root, "src"));
  const colours = knownColours();
  const offences: Offence[] = [];

  for (const absolute of files) {
    const file = relative(root, absolute);
    const source = readFileSync(absolute, "utf8");
    // Class names only ever live in string literals in this codebase.
    for (const match of source.matchAll(/["'`]([^"'`\n]{2,400})["'`]/g)) {
      for (const raw of (match[1] ?? "").split(/\s+/)) {
        const token = raw.replace(VARIANT, "").replace(/^!/, "");
        const slash = token.indexOf("/"); // opacity modifier: bg-accent/10
        const bare = slash === -1 ? token : token.slice(0, slash);
        const dash = bare.indexOf("-");
        if (dash <= 0) continue;
        const prefix = bare.slice(0, dash);
        const suffix = bare.slice(dash + 1);
        const nonColour = COLOUR_PREFIXES[prefix];
        if (!nonColour) continue;
        if (nonColour.test(suffix)) continue;
        // Numeric scales (`text-2`, `border-4`) are never colours.
        if (/^\d/.test(suffix)) continue;
        // Arbitrary values — `bg-[#F8FAFC]` — always resolve, so they are not
        // the invisible failure this test hunts. They ARE a token-discipline
        // problem, but a different one: flagging them here would bury the
        // silent-failure signal under style opinions.
        if (suffix.startsWith("[")) continue;
        if (colours.has(suffix)) continue;
        // `text-body` is a font size, `ring-focus` a ring colour — both real.
        if (scaleKeys(prefix).has(suffix)) continue;
        offences.push({ file, utility: bare, colour: suffix });
      }
    }
  }
  return offences;
}

describe("colour utilities name colours that exist", () => {
  it("finds no utility referring to an undefined colour token", () => {
    const offences = scan();
    const message = offences
      .map((o) => `  ${o.file}: "${o.utility}" — no colour named "${o.colour}"`)
      .join("\n");

    expect(
      offences,
      offences.length === 0
        ? ""
        : `Tailwind silently drops these, so they render as NOTHING:\n${message}\n\n` +
          `Either add the token to tailwind.config.ts + globals.css (both themes), ` +
          `or use an existing one. This is exactly how UX-1 shipped four invisible ` +
          `selected states.`,
    ).toEqual([]);
  });
});

// The same silence by another route: Tailwind reads the source as text, so a name
// put together while the app runs is never generated. The toast icons lost their
// colour this way: `${ICON}:bg-success-tint`.
describe("class names are written out in full", () => {
  it("finds no utility or variant built from a variable", () => {
    const built =
      /\$\{[^}]*\}:!?(?:bg|text|border|ring|flex|size|rounded|items|justify|shrink|h|w|p|m)[-\s`]|[\s"`:](?:bg|text|border|ring|fill|stroke|rounded|size|h|w|p[xy]?|m[xy]?)-\$\{/;
    const offences = sourceFiles(join(process.cwd(), "src")).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => built.test(line))
        .map((line) => `${relative(process.cwd(), file)}: ${line.trim().slice(0, 120)}`),
    );
    expect(offences).toEqual([]);
  });
});

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
const darkStart = css.indexOf("\n.dark {");
const themes = {
  light: css.slice(css.indexOf(":root"), darkStart),
  dark: css.slice(darkStart, css.indexOf("\n}", darkStart)),
};
type Theme = keyof typeof themes;

/** `--name: H S% L%;` as sRGB channels 0–1. */
function rgb(theme: Theme, name: string): [number, number, number] {
  const match = themes[theme].match(
    new RegExp(`--${name}:\\s*([\\d.]+)\\s+([\\d.]+)%\\s+([\\d.]+)%;`),
  );
  if (!match) throw new Error(`--${name} is not defined in the ${theme} theme`);
  const [h, s, l] = [Number(match[1]), Number(match[2]) / 100, Number(match[3]) / 100];
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

function luminance(colour: [number, number, number]): number {
  const [r, g, b] = colour.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const WHITE: [number, number, number] = [1, 1, 1];

function contrast(a: [number, number, number], b: [number, number, number]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const CATEGORIES = ["blue", "orange", "violet", "green", "pink", "cyan"];
const STATUSES = ["success", "warning", "danger"];
const GROUNDS = ["background", "surface-raised", "surface-sunken"];

/** Every [words, ground] pair DESIGN.md allows. */
const TEXT_PAIRS: [string, string][] = [
  ...GROUNDS.flatMap((ground): [string, string][] =>
    [
      "foreground",
      "foreground-soft",
      "muted-foreground",
      "accent",
      "destructive",
      ...CATEGORIES.map((c) => `cat-${c}-ink`),
      ...STATUSES.map((s) => `${s}-ink`),
      "holiday-ink",
      "leave-ink",
    ].map((words) => [words, ground]),
  ),
  ["foreground-soft", "muted"],
  ["muted-foreground", "muted"],
  ["muted-foreground", "accent-tint"],
  ["accent", "accent-tint"],
  ["accent-foreground", "accent"],
  ["destructive-foreground", "destructive"],
  ["destructive", "danger-tint"],
  ...CATEGORIES.map((c): [string, string] => [`cat-${c}-ink`, `cat-${c}-tint`]),
  ...STATUSES.map((s): [string, string] => [`${s}-ink`, `${s}-tint`]),
];

/** Grounds that carry white text whatever the theme. */
const UNDER_WHITE = [
  "action-from",
  "action-to",
  "tooltip",
  ...CATEGORIES.map((c) => `solid-${c}`),
];

describe.each(["light", "dark"] as const)("the %s theme", (theme) => {
  it("defines every token the Tailwind config names", () => {
    // A token missing here resolves to `hsl()` of nothing: invisible, and
    // silent in every other check we have.
    const config = readFileSync(join(process.cwd(), "tailwind.config.ts"), "utf8");
    const names = [
      ...[...config.matchAll(/token\("([a-z-]+)"\)/g)].map((m) => m[1]!),
      ...[...config.matchAll(/trio\("([a-z-]+)"\)/g)].flatMap((m) => [
        m[1]!,
        `${m[1]}-ink`,
        `${m[1]}-tint`,
      ]),
    ];
    expect(names.length).toBeGreaterThan(50);
    const missing = names.filter((name) => !themes[theme].includes(`--${name}:`));
    expect(missing).toEqual([]);
  });

  it("keeps every text pair at 4.5:1 or better", () => {
    const failures = [
      ...TEXT_PAIRS.map(([words, ground]) => ({
        pair: `${words} on ${ground}`,
        ratio: contrast(rgb(theme, words), rgb(theme, ground)),
      })),
      ...UNDER_WHITE.map((ground) => ({
        pair: `white on ${ground}`,
        ratio: contrast(WHITE, rgb(theme, ground)),
      })),
    ]
      .filter(({ ratio }) => ratio < 4.5)
      .map(({ pair, ratio }) => `${pair}: ${ratio.toFixed(2)}`);
    expect(failures).toEqual([]);
  });

  it("keeps the issue-type icons at 3:1, as an icon needs (WCAG 1.4.11)", () => {
    const failures = ["type-story", "type-subtask", "cat-violet", "cat-blue", "cat-pink"]
      .flatMap((icon) => [...GROUNDS, "muted"].map((ground) => ({ icon, ground })))
      .map(({ icon, ground }) => ({
        pair: `${icon} on ${ground}`,
        ratio: contrast(rgb(theme, icon), rgb(theme, ground)),
      }))
      .filter(({ ratio }) => ratio < 3)
      .map(({ pair, ratio }) => `${pair}: ${ratio.toFixed(2)}`);
    expect(failures).toEqual([]);
  });

  it("keeps the focus ring visible against the page", () => {
    for (const ground of GROUNDS) {
      expect(contrast(rgb(theme, "focus-ring"), rgb(theme, ground))).toBeGreaterThanOrEqual(3);
    }
  });
});
