"use client";

import { useRef, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { apiRequest } from "@/shared/lib/api-client";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { deleteConsequence } from "@/features/teams/lib/team-tree";
import type { TeamListItemDto } from "@/features/teams/types/team.types";

// Stitch 24g: what deleting this team does, in its own words (20_teams BR-6).
export function DeleteTeamDialog({
  team,
  onClose,
  onDeleted,
}: {
  /** As the list or the panel read it: its sub-teams come with it (BR-12). */
  team: TeamListItemDto | null;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [working, setWorking] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  async function remove() {
    if (!team || working) return;
    setWorking(true);
    try {
      await apiRequest(`/api/admin/teams/${team.id}`, { method: "DELETE" });
      toast.success(`${team.name} deleted`);
      onDeleted();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't delete the team.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <Dialog open={team !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeButton={false}
        // Cancel, not Close or Delete, takes focus: the safe answer is the
        // one Enter gives.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          cancelRef.current?.focus();
        }}
        overlayClassName="bg-[rgba(0,0,0,0.24)]"
        className="w-[min(480px,94vw)] max-w-none rounded-[28px] border-0 bg-surface p-7 shadow-[0_24px_48px_-12px_rgba(11,13,18,0.18),0_0_1px_rgba(11,13,18,0.08)]"
      >
        <DialogClose
          aria-label="Close"
          className="absolute right-5 top-5 flex size-8 items-center justify-center rounded-full text-[#5F6672] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground dark:hover:bg-muted"
        >
          <MaterialSymbol name={ms.close} size={20} />
        </DialogClose>
        <div className="mb-3.5 flex items-center gap-3.5 pr-8">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#FDEDEC] text-[#C2413F] dark:bg-danger-tint dark:text-danger-text">
            <MaterialSymbol name={ms.delete} size={20} />
          </div>
          <DialogTitle className="text-lg font-semibold leading-[1.3] tracking-[-0.01em] text-[#0B0D12] dark:text-foreground">
            Delete {team?.name}?
          </DialogTitle>
        </div>
        <DialogDescription className="mb-6 mt-0 text-sm leading-[1.55] text-[#5F6672] dark:text-muted-foreground">
          {team ? deleteConsequence(team) : ""}
        </DialogDescription>
        <div className="flex items-center justify-end gap-2.5">
          <DialogClose
            ref={cancelRef}
            type="button"
            disabled={working}
            className="h-9 rounded-full border border-[#E8EAED] px-4 text-[13px] font-semibold text-[#2E3440] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60 dark:border-border dark:text-foreground-soft dark:hover:bg-muted"
          >
            Cancel
          </DialogClose>
          {/* Stitch's #E8706E, darkened to #C55051 so the white label passes (as 22i). */}
          <button
            type="button"
            onClick={remove}
            disabled={working}
            className="h-9 rounded-full bg-[#C55051] px-[18px] text-[13px] font-semibold text-white transition-colors hover:bg-[#B4413F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {working ? "Deleting…" : "Delete team"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
