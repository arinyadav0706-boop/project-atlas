"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { ConfirmDialog } from "@/shared/components/ui/confirm-dialog";
import { apiRequest, ApiRequestError } from "@/shared/lib/api-client";
import { toast } from "@/shared/lib/toast";
import type { ProjectRequestDto } from "@/features/projects/types/project-request.types";

const LINK =
  "rounded text-xs font-medium text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

/** "Your request for X is waiting for an admin" (03_projects BR-22). */
export function ProjectRequestStrip({ requests }: { requests: ProjectRequestDto[] }) {
  const router = useRouter();
  const [cancelling, setCancelling] = useState<ProjectRequestDto | null>(null);

  async function cancel(request: ProjectRequestDto): Promise<boolean> {
    try {
      await apiRequest(`/api/project-requests/${request.id}/cancel`, { method: "POST" });
      toast.success("Request cancelled");
      router.refresh();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't cancel the request.");
      // Answered meanwhile: show what it is now.
      if (error instanceof ApiRequestError && error.status === 409) router.refresh();
      return false;
    }
  }

  return (
    <section
      aria-label="Your project requests"
      className="flex flex-col divide-y divide-accent-line rounded-[14px] border border-accent-line bg-accent-tint"
    >
      {requests.map((request) => (
        <div key={request.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
          <MaterialSymbol name={ms.hourglass_empty} size={18} className="shrink-0 text-brand" />
          <p className="min-w-0 flex-1 text-[13px] text-eagle">
            Your request for <strong className="font-semibold">{request.name}</strong> is waiting for
            an admin.
          </p>
          <div className="flex items-center gap-4">
            <Link href="/projects/requests?view=mine" className={LINK}>
              View
            </Link>
            <button type="button" className={LINK} onClick={() => setCancelling(request)}>
              Cancel request
            </button>
          </div>
        </div>
      ))}
      <ConfirmDialog
        open={cancelling !== null}
        title={`Cancel your request for ${cancelling?.name ?? "this project"}?`}
        description="Admins won't be able to approve it. You can ask again later."
        confirmLabel="Cancel request"
        busyLabel="Cancelling…"
        onConfirm={() => (cancelling ? cancel(cancelling) : Promise.resolve(true))}
        onOpenChange={(open) => !open && setCancelling(null)}
      />
    </section>
  );
}
