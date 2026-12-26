/** A query string with its keys in one order, so two spellings compare equal. */
export function normalizeLinkQuery(search: string): string {
  const q = new URLSearchParams(search.replace(/^\?/, ""));
  q.sort();
  return q.toString();
}
