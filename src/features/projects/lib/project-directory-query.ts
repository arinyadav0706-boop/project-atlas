import type { ProjectStatusDto } from "@/features/projects/types/project.types";

// What the Projects page is showing, as the address bar holds it. Read on the
// server for the first page and in the browser after that.

export interface DirectoryQuery {
  status: ProjectStatusDto;
  q: string;
  starredOnly: boolean;
}

export type DirectoryLayout = "list" | "grid";

export function readDirectoryUrl(params: URLSearchParams): {
  query: DirectoryQuery;
  layout: DirectoryLayout;
} {
  return {
    query: {
      status: params.get("status") === "archived" ? "ARCHIVED" : "ACTIVE",
      q: (params.get("q") ?? "").trim().slice(0, 100),
      starredOnly: params.get("starred") === "1",
    },
    layout: params.get("view") === "grid" ? "grid" : "list",
  };
}

/** Only what differs from the plain page, so `/projects` stays `/projects`. */
export function directoryUrl(query: DirectoryQuery, layout: DirectoryLayout): string {
  const params = new URLSearchParams();
  if (query.status === "ARCHIVED") params.set("status", "archived");
  if (query.q) params.set("q", query.q);
  if (query.starredOnly) params.set("starred", "1");
  if (layout === "grid") params.set("view", "grid");
  const search = params.toString();
  return search ? `/projects?${search}` : "/projects";
}

export function sameQuery(a: DirectoryQuery, b: DirectoryQuery): boolean {
  return a.status === b.status && a.q === b.q && a.starredOnly === b.starredOnly;
}
