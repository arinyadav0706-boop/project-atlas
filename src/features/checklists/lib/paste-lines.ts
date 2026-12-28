// SUB-11: a paste of several lines into the add field is several items.
// Pure, and free of zod, so the issue page can read it without the schemas.

/** The non-empty lines of a paste, trimmed, in order. */
export function pastedLines(text: string): string[] {
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}
