// BR-9: an item's text as a subtask. Items allow 500 characters and issue
// titles 200, so a long item is cut at a word boundary and the whole text
// moves into the description — nothing the person wrote is lost.

export const SUBTASK_TITLE_MAX = 200;

export function subtaskFromText(text: string): { title: string; description?: string } {
  if (text.length <= SUBTASK_TITLE_MAX) return { title: text };
  // Whole code points only, so an emoji is never cut in half, within the
  // UTF-16 units the issue title schema counts (zod's max is `length`).
  let room = "";
  for (const ch of text) {
    if (room.length + ch.length > SUBTASK_TITLE_MAX - 1) break;
    room += ch;
  }
  const space = room.lastIndexOf(" ");
  // A word boundary only if it keeps most of the room; one 190-character
  // "word" (a URL) is cut where it stands.
  const cut = space >= SUBTASK_TITLE_MAX / 2 ? room.slice(0, space) : room;
  return { title: `${cut.trimEnd()}…`, description: text };
}
