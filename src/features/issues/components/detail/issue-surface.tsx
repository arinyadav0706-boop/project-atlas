"use client";

import { createContext, useContext } from "react";

// Where an issue's sections are drawn. The drawer (Stitch 10) sets the same
// sections smaller than the page (Stitch 11) does: a 380px column instead of
// 760px. The sections read it here rather than through a prop on each.
export type IssueSurface = "page" | "drawer";

const SurfaceContext = createContext<IssueSurface>("page");
// The project whose page the drawer is open over: its issues can open in the
// same drawer, another project's can't (the drawer reads by key in one project).
const DrawerProjectContext = createContext<string | null>(null);

export function IssueSurfaceProvider({
  surface,
  projectId = null,
  children,
}: {
  surface: IssueSurface;
  projectId?: string | null;
  children: React.ReactNode;
}) {
  return (
    <SurfaceContext.Provider value={surface}>
      <DrawerProjectContext.Provider value={projectId}>{children}</DrawerProjectContext.Provider>
    </SurfaceContext.Provider>
  );
}

export function useIssueSurface(): IssueSurface {
  return useContext(SurfaceContext);
}

export function useDrawerProject(): string | null {
  return useContext(DrawerProjectContext);
}
