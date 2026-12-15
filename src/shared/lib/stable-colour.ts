// A colour that is always the same for the same person or project.
//
// Derived from the text rather than stored: the same key gives the same colour
// on every screen and every machine, with no column nobody would ever edit.
// Class names are written out because Tailwind can't see a built string.

const GROUNDS = [
  "bg-solid-blue",
  "bg-solid-orange",
  "bg-solid-violet",
  "bg-solid-green",
  "bg-solid-pink",
  "bg-solid-cyan",
] as const;

function pick(text: string, count: number): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash % count;
}

/** A background class that white text is readable on, in both themes. */
export function stableColour(text: string): (typeof GROUNDS)[number] {
  return GROUNDS[pick(text, GROUNDS.length)]!;
}

// The Stitch screens' palette (05): bright grounds for avatars, and the same
// colour at 12% behind its own text for project keys. Same order as GROUNDS,
// so a project keeps its colour family.
const BRIGHT = [
  "bg-cat-blue",
  "bg-cat-orange",
  "bg-cat-violet",
  "bg-cat-green",
  "bg-cat-pink",
  "bg-cat-cyan",
] as const;

const TINTED = [
  "bg-cat-blue/[0.12] text-cat-blue",
  "bg-cat-orange/[0.12] text-cat-orange",
  "bg-cat-violet/[0.12] text-cat-violet",
  "bg-cat-green/[0.12] text-cat-green",
  "bg-cat-pink/[0.12] text-cat-pink",
  "bg-cat-cyan/[0.12] text-cat-cyan",
] as const;

// A project's name takes its key's colour on hover (Stitch 05).
const HOVER_TEXT = [
  "group-hover:text-cat-blue",
  "group-hover:text-cat-orange",
  "group-hover:text-cat-violet",
  "group-hover:text-cat-green",
  "group-hover:text-cat-pink",
  "group-hover:text-cat-cyan",
] as const;

export function stableHoverText(text: string): (typeof HOVER_TEXT)[number] {
  return HOVER_TEXT[pick(text, HOVER_TEXT.length)]!;
}

export function stableBright(text: string): (typeof BRIGHT)[number] {
  return BRIGHT[pick(text, BRIGHT.length)]!;
}

export function stableTinted(text: string): (typeof TINTED)[number] {
  return TINTED[pick(text, TINTED.length)]!;
}

/**
 * "Kavya Iyer" → "KI". One letter for one word, "?" for nothing.
 * Words that don't start with a letter or digit are notes, not names:
 * "Kavya Iyer (Contractor)" is still "KI".
 */
export function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter((word) => /^[\p{L}\p{N}]/u.test(word));
  const letters = words.length > 1 ? [words[0]!, words[words.length - 1]!] : words;
  return (
    letters
      .map((word) => [...word][0]!)
      .join("")
      .toUpperCase() || "?"
  );
}
