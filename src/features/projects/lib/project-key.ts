// A key to start from, taken from the project's name (03_projects.md, Create
// project): initials for several words, the first three letters of a single one.

const SMALL_WORDS = new Set(["a", "an", "and", "for", "in", "of", "on", "the", "to"]);
const MAX_INITIALS = 4;

/** "Design System" → "DS", "Engineering" → "ENG", "" when there is nothing to use. */
export function suggestProjectKey(name: string): string {
  const words = name
    .normalize("NFD")
    // "Équipe" → "Equipe": a key only takes A to Z.
    .replace(/\p{M}/gu, "")
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word && !SMALL_WORDS.has(word.toLowerCase()));

  const initials = startWithLetter(words.map((word) => word[0]).join("")).slice(0, MAX_INITIALS);
  if (words.length > 1 && initials.length > 1) return initials;

  const word = words.map(startWithLetter).find((candidate) => candidate.length > 1) ?? "";
  return word.slice(0, 3);
}

function startWithLetter(text: string): string {
  return text.replace(/^[0-9]+/, "").toUpperCase();
}
