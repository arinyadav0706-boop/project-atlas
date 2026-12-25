// Prisma compiles `{ equals, mode: "insensitive" }` to `ILIKE $1` and passes the
// value through as a pattern, so `_` and `%` act as wildcards: `a_b@x.com`
// would match `axb@x.com`. Escaping them (Postgres' default ILIKE escape is
// `\`) makes it an exact, case-insensitive comparison. Use this for every
// identity or uniqueness lookup (emails, names, keys).
export function insensitiveEquals(value: string): { equals: string; mode: "insensitive" } {
  return { equals: value.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" };
}
