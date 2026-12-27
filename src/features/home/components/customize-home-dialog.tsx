"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import {
  HOME_ROWS,
  moveRow,
  PANEL_LABEL,
  ROW_LABEL,
  ROW_PANELS,
  type HomePanelId,
  type HomeRowId,
} from "@/features/home/lib/home-layout";
import type { HomeLayoutDto } from "@/features/home/types/home.types";

// Customize Home (ADR-0068, BR-26): reorder rows with Move up / Move down,
// show or hide each panel the viewer can have, or reset. Buttons rather than
// drag, so the keyboard and screen readers get the same control (HOME-15).

const MOVE =
  "flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

export function CustomizeHome({ layout, available }: { layout: HomeLayoutDto; available: HomePanelId[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<HomeRowId[]>(layout.rows);
  const [hidden, setHidden] = useState<Set<HomePanelId>>(new Set(layout.hidden));
  const [busy, setBusy] = useState<"save" | "reset" | null>(null);

  function openDialog() {
    // Start from what is saved, not from an edit that was cancelled.
    setRows(layout.rows);
    setHidden(new Set(layout.hidden));
    setOpen(true);
  }

  // Rows with no panel for this viewer are not listed; moves step over them.
  const listed = (row: HomeRowId) => ROW_PANELS[row].some((p) => available.includes(p));

  function move(index: number, by: -1 | 1) {
    setRows((current) => moveRow(current, index, by, listed) ?? current);
  }

  function toggle(panel: HomePanelId, shown: boolean) {
    setHidden((current) => {
      const next = new Set(current);
      if (shown) next.delete(panel);
      else next.add(panel);
      return next;
    });
  }

  async function run(kind: "save" | "reset") {
    setBusy(kind);
    try {
      if (kind === "save") {
        await apiRequest("/api/home/layout", { method: "PUT", body: { rows, hidden: [...hidden] } });
        toast.success("Home layout saved");
      } else {
        await apiRequest("/api/home/layout", { method: "DELETE" });
        toast.success("Home is back to the default layout");
      }
      setOpen(false);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        className="flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <MaterialSymbol name="tune" size={16} className="text-muted-foreground" />
        Customize
      </button>

      <Dialog open={open} onOpenChange={(next) => busy === null && setOpen(next)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl p-6 sm:max-w-[520px]">
          <DialogTitle>Customize Home</DialogTitle>
          <DialogDescription>
            Move rows up or down, and choose the panels you want. A panel beside a hidden one takes the whole row.
          </DialogDescription>

          <ol className="mt-4 flex flex-col gap-2" aria-label="Home rows, top to bottom">
            {rows.map((row, index) => {
              const panels = ROW_PANELS[row].filter((p) => available.includes(p));
              if (panels.length === 0) return null;
              return (
                <li key={row} className="rounded-xl border border-border-subtle p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-foreground">{ROW_LABEL[row]}</span>
                    <span className="flex items-center gap-0.5">
                      <button
                        type="button"
                        className={MOVE}
                        disabled={moveRow(rows, index, -1, listed) === null}
                        onClick={() => move(index, -1)}
                        aria-label={`Move ${ROW_LABEL[row]} up`}
                      >
                        <MaterialSymbol name="keyboard_arrow_up:opsz=24" size={20} />
                      </button>
                      <button
                        type="button"
                        className={MOVE}
                        disabled={moveRow(rows, index, 1, listed) === null}
                        onClick={() => move(index, 1)}
                        aria-label={`Move ${ROW_LABEL[row]} down`}
                      >
                        <MaterialSymbol name="keyboard_arrow_down:opsz=24" size={20} />
                      </button>
                    </span>
                  </div>
                  <ul className={cn("mt-2 grid gap-x-4 gap-y-1.5", panels.length > 1 && "sm:grid-cols-2")}>
                    {panels.map((panel) => {
                      const id = `home-panel-${panel}`;
                      return (
                        <li key={panel} className="flex items-center gap-2">
                          <Checkbox
                            id={id}
                            checked={!hidden.has(panel)}
                            onCheckedChange={(checked) => toggle(panel, checked === true)}
                          />
                          <label htmlFor={id} className="text-[13px] text-foreground-soft">
                            {PANEL_LABEL[panel]}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </li>
              );
            })}
          </ol>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              disabled={busy !== null || (!layout.customized && isUntouched(rows, hidden))}
              loading={busy === "reset"}
              onClick={() => void run("reset")}
            >
              <MaterialSymbol name="restart_alt" size={16} />
              Reset to default
            </Button>
            <div className="flex gap-2">
              <Button variant="ghost" disabled={busy !== null} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button loading={busy === "save"} disabled={busy !== null} onClick={() => void run("save")}>
                Save
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function isUntouched(rows: HomeRowId[], hidden: Set<HomePanelId>) {
  return hidden.size === 0 && rows.every((r, i) => r === HOME_ROWS[i]);
}
