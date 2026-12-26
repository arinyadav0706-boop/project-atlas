"use client";

import { createContext, useContext, useState } from "react";
import type { ChecklistDto } from "@/features/checklists/types/checklist.types";

// One issue's checklist, shared by the section that edits it and the title
// row's "3/7" chip (41_checklists §5), so a tick shows in both at once without
// re-rendering the page. A fresh server read (another section's refresh)
// replaces the local state: it is newer than anything held here.

interface ChecklistState {
  checklist: ChecklistDto;
  setChecklist: (next: ChecklistDto) => void;
}

const ChecklistContext = createContext<ChecklistState | null>(null);

export function ChecklistProvider({
  initial,
  children,
}: {
  initial: ChecklistDto;
  children: React.ReactNode;
}) {
  const [checklist, setChecklist] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setChecklist(initial);
  }
  return (
    <ChecklistContext.Provider value={{ checklist, setChecklist }}>
      {children}
    </ChecklistContext.Provider>
  );
}

/** Null outside a provider, so a shared component can render without one. */
export function useChecklist(): ChecklistState | null {
  return useContext(ChecklistContext);
}
