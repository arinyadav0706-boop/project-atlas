"use client";

import { useState } from "react";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { timesheetAdminApi } from "@/features/timesheets/api/timesheet-admin-api";
import { minutesLabel } from "@/features/timesheets/lib/format";
import type { AdminActivityDto } from "@/features/timesheets/types/timesheet-admin.types";
import { ADMIN_DIALOG, SECONDARY_PILL, SOLID_PILL } from "@/features/timesheets/components/admin/timesheet-admin-parts";

// 30h: archive, never delete (39 BR-7). Weeks that use it keep it; pins stop
// adding it to new weeks.
export function ArchiveActivityDialog({
  activity,
  onClose,
  onArchived,
}: {
  activity: AdminActivityDto;
  onClose: () => void;
  onArchived: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  async function archive() {
    setBusy(true);
    try {
      await timesheetAdminApi.updateActivity(activity.id, { archived: true });
      await onArchived();
      toast.success(`${activity.name} archived`, {
        action: {
          label: "Undo",
          onClick: () =>
            void timesheetAdminApi.updateActivity(activity.id, { archived: false }).then(onArchived),
        },
      });
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't archive it.");
      setBusy(false);
    }
  }

  const pinned = activity.pinnedCount;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeButton={false}
        overlayClassName="bg-[rgba(11,13,18,0.4)]"
        className={cn(ADMIN_DIALOG, "w-[min(480px,94vw)]")}
      >
        <span className="mb-4 flex size-10 items-center justify-center rounded-xl bg-[rgba(247,103,7,0.12)] text-[#F76707] dark:bg-cat-orange-tint dark:text-cat-orange-ink">
          <MaterialSymbol name={ms.inventory_2} size={20} />
        </span>
        <DialogTitle className="mb-3 text-xl font-semibold text-[#0B0D12] dark:text-foreground">
          Archive {activity.name}?
        </DialogTitle>
        <DialogDescription className="mb-3 mt-0 text-sm text-[#2E3440] dark:text-foreground-soft">
          It leaves the Add row list. Weeks that already use it keep it.
        </DialogDescription>
        <div className="mb-3 flex flex-col gap-2 rounded-[10px] bg-[#F8F9FA] p-3 text-[13px] text-[#2E3440] dark:bg-surface-sunken dark:text-foreground-soft">
          <p className="flex items-center gap-2">
            <MaterialSymbol name={ms.schedule} size={16} className="text-[#5F6672] dark:text-muted-foreground" />
            {activity.usageMinutes30d === 0
              ? "No time logged in the last 30 days"
              : `${minutesLabel(activity.usageMinutes30d)} logged in the last 30 days`}
          </p>
          <p className="flex items-start gap-2">
            <MaterialSymbol name={ms.push_pin} size={16} className="mt-px text-[#5F6672] dark:text-muted-foreground" />
            {pinned === 0
              ? "Nobody has it pinned."
              : `${pinned} ${pinned === 1 ? "person has" : "people have"} it pinned — it won't be added to their new weeks.`}
          </p>
        </div>
        <p className="mb-6 text-sm text-[#5F6672] dark:text-muted-foreground">You can restore it at any time.</p>
        <div className="flex justify-end gap-2.5">
          <DialogClose className={SECONDARY_PILL} autoFocus>
            Cancel
          </DialogClose>
          <button type="button" className={SOLID_PILL} onClick={archive} disabled={busy}>
            Archive activity
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
