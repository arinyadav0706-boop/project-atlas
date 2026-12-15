"use client";

import { createContext, useContext } from "react";

// Where an issue's sections are drawn. The drawer (Stitch 10) sets the same
// sections smaller than the page (Stitch 11) does: a 380px column instead of
// 760px. The sections read it here rather than through a prop on each.
export type IssueSurface = "page" | "drawer";

const SurfaceContext = createContext<IssueSurface>("page");

export function IssueSurfaceProvider({
  surface,
  children,
}: {
  surface: IssueSurface;
  children: React.ReactNode;
}) {
  return <SurfaceContext.Provider value={surface}>{children}</SurfaceContext.Provider>;
}

export function useIssueSurface(): IssueSurface {
  return useContext(SurfaceContext);
}
