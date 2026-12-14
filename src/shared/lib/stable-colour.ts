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

/** A background class that white text is readable on, in both themes. */
export function stableColour(text: string): (typeof GROUNDS)[number] {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return GROUNDS[hash % GROUNDS.length]!;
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
