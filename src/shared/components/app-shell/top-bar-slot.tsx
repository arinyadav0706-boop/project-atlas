"use client";

import { createContext, useContext, useState } from "react";
import { createPortal } from "react-dom";

// A place in the top bar, left of search, for a page's own controls. Stitch 11
// puts the issue's arrows, copy link and ⋯ menu in the bar beside the
// breadcrumb; a portal keeps that state inside the page that owns it.

type Store = { el: HTMLElement | null; setEl: (el: HTMLElement | null) => void };
const SlotContext = createContext<Store>({ el: null, setEl: () => {} });

export function TopBarSlotProvider({ children }: { children: React.ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  return <SlotContext.Provider value={{ el, setEl }}>{children}</SlotContext.Provider>;
}

export function TopBarSlotTarget() {
  const { setEl } = useContext(SlotContext);
  return <div ref={setEl} className="flex shrink-0 items-center empty:hidden" />;
}

export function TopBarActions({ children }: { children: React.ReactNode }) {
  const { el } = useContext(SlotContext);
  return el ? createPortal(children, el) : null;
}
