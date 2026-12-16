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

// A project key in its own colour on that colour at 12% (Stitch 05). The
// letters use the -ink shade: Stitch's bright ones were 2.1–4.2:1 (UI-48).
const TINTED = [
  "bg-cat-blue/[0.12] text-cat-blue-ink",
  "bg-cat-orange/[0.12] text-cat-orange-ink",
  "bg-cat-violet/[0.12] text-cat-violet-ink",
  "bg-cat-green/[0.12] text-cat-green-ink",
  "bg-cat-pink/[0.12] text-cat-pink-ink",
  "bg-cat-cyan/[0.12] text-cat-cyan-ink",
] as const;

// A project's name takes its key's colour on hover (Stitch 05), as words.
const HOVER_TEXT = [
  "group-hover:text-cat-blue-ink",
  "group-hover:text-cat-orange-ink",
  "group-hover:text-cat-violet-ink",
  "group-hover:text-cat-green-ink",
  "group-hover:text-cat-pink-ink",
  "group-hover:text-cat-cyan-ink",
] as const;

export function stableHoverText(text: string): (typeof HOVER_TEXT)[number] {
  return HOVER_TEXT[pick(text, HOVER_TEXT.length)]!;
}

export function stableTinted(text: string): (typeof TINTED)[number] {
  return TINTED[pick(text, TINTED.length)]!;
}

// The same colour as a solid tint, which Stitch 06 draws for avatars and the
// header's key circle (e.g. #F3F0FF), where 05's tiles mix the colour at 12%.
// Same order as TINTED, so a key keeps its hue on both screens.
const TINT = [
  "bg-cat-blue-tint text-cat-blue-ink",
  "bg-cat-orange-tint text-cat-orange-ink",
  "bg-cat-violet-tint text-cat-violet-ink",
  "bg-cat-green-tint text-cat-green-ink",
  "bg-cat-pink-tint text-cat-pink-ink",
  "bg-cat-cyan-tint text-cat-cyan-ink",
] as const;

export function stableTint(text: string): (typeof TINT)[number] {
  return TINT[pick(text, TINT.length)]!;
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
