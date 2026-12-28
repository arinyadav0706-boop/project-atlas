// Prisma compiles `{ equals, mode: "insensitive" }` to `ILIKE $1` and passes the
// value through as a pattern, so `_` and `%` act as wildcards: `a_b@x.com`
// would match `axb@x.com`. Escaping them (Postgres' default ILIKE escape is
// `\`) makes it an exact, case-insensitive comparison. Use this for every
// identity or uniqueness lookup (emails, names, keys).
export function insensitiveEquals(value: string): { equals: string; mode: "insensitive" } {
  return { equals: escapeLike(value), mode: "insensitive" };
}

// `contains` has the same hole (SEC-7): it becomes `ILIKE '%' || $1 || '%'`
// unescaped, so a search for "%" would match everyone. Use this for every
// free-text search filter.
export function insensitiveContains(value: string): { contains: string; mode: "insensitive" } {
  return { contains: escapeLike(value), mode: "insensitive" };
}

/** Makes `%`, `_` and `\` literal inside a LIKE/ILIKE pattern. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}
