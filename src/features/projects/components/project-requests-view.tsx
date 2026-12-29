"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { lazyResolver } from "@/shared/lib/lazy-resolver";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { PillPagination } from "@/shared/components/ui/pill-pagination";
import { SegmentedControl } from "@/shared/components/ui/segmented-control";
import { ConfirmDialog } from "@/shared/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { apiRequest, ApiRequestError } from "@/shared/lib/api-client";
import { toast } from "@/shared/lib/toast";
import { cn } from "@/shared/lib/utils";
import { AdminPill, BODY_ROW, HEAD_ROW, LIST_CARD } from "@/features/admin/components/admin-parts";
import { useIsClient } from "@/features/timesheets/hooks/use-is-client";
import {
  CreateProjectForm,
  preloadCreateProjectFormWhenIdle,
  PROJECT_DIALOG,
  PROJECT_DIALOG_OVERLAY,
  ProjectDialogHeader,
} from "@/features/projects/components/create-project-dialog";
import { suggestProjectKey } from "@/features/projects/lib/project-key";
import type {
  ProjectRequestDto,
  ProjectRequestPageDto,
  ProjectRequestStatusDto,
} from "@/features/projects/types/project-request.types";
import { REQUEST_REASON_MAX } from "@/features/projects/types/project-request.types";
import type { DeclineProjectRequestInput } from "@/features/projects/validation/project-request.schemas";

// The decline schema (and zod) loads when the page is idle, not with it
// (PERF-26).
const declineResolver = lazyResolver(() =>
  Promise.all([
    import("@hookform/resolvers/zod"),
    import("@/features/projects/validation/project-request.schemas"),
  ]).then(([{ zodResolver }, { declineProjectRequestSchema }]) => zodResolver(declineProjectRequestSchema)),
);

// 03_projects §UI "Project requests" (ADR-0090). The admin tables' parts
// (Stitch 24) and Stitch 05b's create dialog for Approve.

type View = "review" | "mine";

const STATUS_LABEL: Record<ProjectRequestStatusDto, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
};

const STATUS_TONE = {
  PENDING: "orange",
  APPROVED: "green",
  DECLINED: "grey",
  CANCELLED: "grey",
} as const satisfies Record<ProjectRequestStatusDto, "orange" | "green" | "grey">;

const STATUSES: ProjectRequestStatusDto[] = ["PENDING", "APPROVED", "DECLINED", "CANCELLED"];

const PILL_BUTTON =
  "inline-flex h-8 items-center rounded-full px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60";

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export function ProjectRequestsView({
  page,
  view,
  status,
  canReview,
  currentUserId,
}: {
  page: ProjectRequestPageDto;
  view: View;
  status: ProjectRequestStatusDto | null;
  canReview: boolean;
  currentUserId: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const isClient = useIsClient();
  const [approving, setApproving] = useState<ProjectRequestDto | null>(null);
  const [declining, setDeclining] = useState<ProjectRequestDto | null>(null);
  const [cancelling, setCancelling] = useState<ProjectRequestDto | null>(null);
  const { data, pagination, counts } = page;
  const reviewing = view === "review";
  // Approve and Decline open forms whose code loads apart (PERF-26); a
  // reviewer gets it while the page is idle.
  useEffect(() => {
    if (!canReview) return;
    const cancelForm = preloadCreateProjectFormWhenIdle();
    const cancelDecline = declineResolver.whenIdle();
    return () => {
      cancelForm();
      cancelDecline();
    };
  }, [canReview]);

  function setParams(next: Record<string, string | number | undefined>) {
    const sp = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined || value === "") sp.delete(key);
      else sp.set(key, String(value));
    }
    const qs = sp.toString();
    router.push(qs ? `/projects/requests?${qs}` : "/projects/requests");
  }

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

  const pages = Math.max(1, Math.ceil(pagination.total / pagination.pageSize));
  const from = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const to = Math.min(pagination.total, pagination.page * pagination.pageSize);
  const columns = reviewing ? 6 : 5;

  return (
    <div>
      <Link
        href="/projects"
        className="inline-flex items-center gap-1 rounded text-xs font-medium text-[#5F6672] hover:text-[#0B0D12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground dark:hover:text-foreground"
      >
        <MaterialSymbol name={ms.arrow_back} size={14} />
        Projects
      </Link>
      <header className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold leading-[1.3] tracking-[-0.01em] text-[#0B0D12] dark:text-foreground">
            Project requests
          </h1>
          <p className="mt-0.5 text-sm text-[#5F6672] dark:text-muted-foreground">
            {reviewing
              ? "Approve to create the project with the requester as its lead, or decline with a reason."
              : "Projects you asked for, and what happened to them."}
          </p>
        </div>
        {canReview && (
          <SegmentedControl
            label="Which requests"
            look="stitch"
            value={view}
            options={[
              { value: "review", label: "To review" },
              { value: "mine", label: "Your requests" },
            ]}
            onChange={(next) => setParams({ view: next, status: undefined, page: undefined })}
          />
        )}
      </header>

      {reviewing && (
        <div className="mt-5">
          <SegmentedControl
            label="Status"
            look="stitch"
            value={status ?? "PENDING"}
            options={STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s], count: counts[s] }))}
            onChange={(next) => setParams({ status: next, page: undefined })}
          />
        </div>
      )}

      <div className={cn(LIST_CARD, "mt-4")}>
        <table className="w-full table-fixed border-collapse">
          <colgroup>
            {reviewing && <col className="w-[20%]" />}
            <col className="w-[22%]" />
            <col />
            <col className="w-[12%]" />
            <col className="w-[16%]" />
            <col className="w-[200px]" />
          </colgroup>
          <thead>
            <tr className={HEAD_ROW}>
              {reviewing && (
                <th scope="col" className="pl-5 font-semibold">
                  Requested by
                </th>
              )}
              <th scope="col" className={cn("font-semibold", !reviewing && "pl-5")}>
                Project
              </th>
              <th scope="col" className="font-semibold">
                Why
              </th>
              <th scope="col" className="font-semibold">
                Asked
              </th>
              <th scope="col" className="font-semibold">
                Status
              </th>
              <th scope="col" className="pr-5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td
                  colSpan={columns}
                  className="h-28 text-center text-[13px] text-[#5F6672] dark:text-muted-foreground"
                >
                  {reviewing
                    ? `No ${STATUS_LABEL[status ?? "PENDING"].toLowerCase()} requests.`
                    : "You haven't asked for a project yet."}
                </td>
              </tr>
            ) : (
              data.map((request) => (
                <tr key={request.id} className={cn(BODY_ROW, "h-auto align-top [&>td]:py-3.5")}>
                  {reviewing && (
                    <td className="pl-5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <UserAvatar
                          name={request.requester.name}
                          src={request.requester.avatarUrl}
                          className="size-7 text-[11px] font-semibold"
                        />
                        <span className="truncate text-[13px] font-medium text-[#0B0D12] dark:text-foreground">
                          {request.requester.name}
                        </span>
                      </div>
                    </td>
                  )}
                  <td className={cn(!reviewing && "pl-5")}>
                    <div className="min-w-0 pr-3">
                      <div className="truncate text-[13px] font-medium text-[#0B0D12] dark:text-foreground">
                        {request.project ? (
                          <Link href={`/projects/${request.project.id}`} className="hover:underline">
                            {request.project.name}
                          </Link>
                        ) : (
                          request.name
                        )}
                      </div>
                      {(request.project?.key ?? request.key) && (
                        <span className="mt-1 inline-block rounded bg-[#EEF4FC] px-1.5 py-px font-mono text-[11.5px] font-medium text-[#1F63B8] dark:bg-accent-tint dark:text-primary-ink">
                          {request.project?.key ?? request.key}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <p className="line-clamp-2 pr-4 text-[13px] text-[#2E3440] dark:text-foreground-soft" title={request.reason}>
                      {request.reason}
                    </p>
                    {request.status === "DECLINED" && request.declineReason && (
                      <p className="mt-1 line-clamp-2 pr-4 text-xs text-[#5F6672] dark:text-muted-foreground">
                        Declined: {request.declineReason}
                      </p>
                    )}
                  </td>
                  <td className="text-[13px] tabular-nums text-[#5F6672] dark:text-muted-foreground">
                    <time dateTime={request.createdAt}>{isClient ? DATE.format(new Date(request.createdAt)) : ""}</time>
                  </td>
                  <td>
                    <AdminPill tone={STATUS_TONE[request.status]}>{STATUS_LABEL[request.status]}</AdminPill>
                    {request.decidedBy && (
                      <div className="mt-1 truncate text-xs text-[#5F6672] dark:text-muted-foreground">
                        by {request.decidedBy.id === currentUserId ? "you" : request.decidedBy.name}
                      </div>
                    )}
                  </td>
                  <td className="pr-5 text-right">
                    {request.status === "PENDING" && reviewing && (
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setDeclining(request)}
                          className={cn(
                            PILL_BUTTON,
                            "text-[#2E3440] hover:bg-[#F1F3F5] dark:text-foreground-soft dark:hover:bg-muted",
                          )}
                        >
                          Decline
                        </button>
                        <button
                          type="button"
                          onClick={() => setApproving(request)}
                          className={cn(PILL_BUTTON, "bg-[#2373CF] text-white hover:bg-[#1F63B8]")}
                        >
                          Approve
                        </button>
                      </div>
                    )}
                    {request.status === "PENDING" && !reviewing && request.requester.id === currentUserId && (
                      <button
                        type="button"
                        onClick={() => setCancelling(request)}
                        className={cn(
                          PILL_BUTTON,
                          "text-[#2E3440] hover:bg-[#F1F3F5] dark:text-foreground-soft dark:hover:bg-muted",
                        )}
                      >
                        Cancel request
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <PillPagination
          label="Request pages"
          noun="Requests"
          page={pagination.page}
          pages={pages}
          from={from}
          to={to}
          total={pagination.total}
          pageSize={pagination.pageSize}
          onPage={(p) => setParams({ page: p })}
          onPageSize={(s) => setParams({ pageSize: s, page: undefined })}
          sizes={[25, 50, 100]}
          caret="glyph"
          className="border-t border-[#E8EAED] px-5 dark:border-border"
        />
      </div>

      <ApproveDialog
        request={approving}
        onClose={() => setApproving(null)}
        onApproved={() => {
          setApproving(null);
          router.refresh();
        }}
        onStale={() => router.refresh()}
      />
      <DeclineDialog
        request={declining}
        onClose={() => setDeclining(null)}
        onDeclined={() => {
          setDeclining(null);
          router.refresh();
        }}
        onStale={() => router.refresh()}
      />
      <ConfirmDialog
        open={cancelling !== null}
        title={`Cancel your request for ${cancelling?.name ?? "this project"}?`}
        description="Admins won't be able to approve it. You can ask again later."
        confirmLabel="Cancel request"
        busyLabel="Cancelling…"
        onConfirm={() => (cancelling ? cancel(cancelling) : Promise.resolve(true))}
        onOpenChange={(open) => !open && setCancelling(null)}
      />
    </div>
  );
}

/** BR-19: the create form, prefilled, with the requester as lead. */
function ApproveDialog({
  request,
  onClose,
  onApproved,
  onStale,
}: {
  request: ProjectRequestDto | null;
  onClose: () => void;
  onApproved: () => void;
  onStale: () => void;
}) {
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeButton={false} overlayClassName={PROJECT_DIALOG_OVERLAY} className={PROJECT_DIALOG}>
        <ProjectDialogHeader title="Approve request" />
        {request && (
          <>
            <div className="mt-4 flex items-start gap-3 rounded-xl bg-muted/60 p-3">
              <UserAvatar
                name={request.requester.name}
                src={request.requester.avatarUrl}
                className="size-7 text-[11px] font-semibold"
              />
              <div className="min-w-0 text-[13px]">
                <div className="font-medium text-foreground">{request.requester.name} asked for it</div>
                <p className="mt-0.5 whitespace-pre-line break-words text-muted-foreground">{request.reason}</p>
              </div>
            </div>
            {/* Keyed by request, so each opening starts from that request. */}
            <CreateProjectForm
              key={request.id}
              onCancel={onClose}
              defaults={{ name: request.name, key: request.key ?? suggestProjectKey(request.name), description: "" }}
              keyIsOwn={request.key !== null}
              onFailed={onStale}
              submitUrl={`/api/project-requests/${request.id}/approve`}
              submitLabel="Approve and create"
              note={`${request.requester.name} will be the project lead. Everyone in the organization can view active projects.`}
              onCreated={(project) => {
                toast.success(`${project.name} created. ${request.requester.name} is its lead.`);
                onApproved();
              }}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** ConfirmDialog's look, with the optional reason the requester will see. */
function DeclineDialog({
  request,
  onClose,
  onDeclined,
  onStale,
}: {
  request: ProjectRequestDto | null;
  onClose: () => void;
  onDeclined: () => void;
  onStale: () => void;
}) {
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeButton={false}
        overlayClassName="bg-[rgba(16,24,40,0.24)]"
        className="max-w-[480px] rounded-[28px] border-0 bg-surface p-6 shadow-[0_24px_48px_rgba(16,24,40,0.16)]"
      >
        {request && (
          <DeclineForm key={request.id} request={request} onClose={onClose} onDeclined={onDeclined} onStale={onStale} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function DeclineForm({
  request,
  onClose,
  onDeclined,
  onStale,
}: {
  request: ProjectRequestDto;
  onClose: () => void;
  onDeclined: () => void;
  onStale: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const form = useForm<DeclineProjectRequestInput>({
    resolver: declineResolver,
    defaultValues: { reason: "" },
  });
  const length = (useWatch({ control: form.control, name: "reason" }) ?? "").length;
  const error = form.formState.errors.reason?.message;

  async function onSubmit(input: DeclineProjectRequestInput) {
    setBusy(true);
    try {
      await apiRequest(`/api/project-requests/${request.id}/decline`, { method: "POST", body: input });
      toast.success(`Declined ${request.requester.name}'s request`);
      onDeclined();
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : "Couldn't decline the request.");
      // Answered meanwhile: show what it is now.
      if (failure instanceof ApiRequestError && failure.status === 409) onStale();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <DialogTitle className="mb-2 text-lg font-semibold tracking-normal text-[#0B0D12] dark:text-foreground">
        Decline {request.requester.name}&apos;s request for {request.name}?
      </DialogTitle>
      <DialogDescription className="mb-4 mt-0 text-[13px] leading-[1.55] text-[#5F6672] dark:text-muted-foreground">
        They&apos;ll be told it was declined, with your reason if you give one.
      </DialogDescription>
      <div className="mb-1.5 flex items-baseline justify-between">
        <label htmlFor="decline-reason" className="text-[13px] font-medium text-[#2E3440] dark:text-foreground-soft">
          Reason (optional)
        </label>
        <span className="text-xs tabular-nums text-[#5F6672] dark:text-muted-foreground">
          {length}/{REQUEST_REASON_MAX}
        </span>
      </div>
      <textarea
        id="decline-reason"
        rows={3}
        maxLength={REQUEST_REASON_MAX}
        autoFocus
        aria-invalid={error ? true : undefined}
        className="w-full resize-none rounded-[14px] border border-[#E8EAED] bg-surface px-3.5 py-2 text-[13px] text-[#0B0D12] placeholder:text-[#5F6672] focus-visible:border-[#2F7EDA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/30 dark:border-border dark:text-foreground"
        placeholder="e.g. Use the existing Mobile project instead"
        {...form.register("reason")}
      />
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
      <div className="mt-6 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="h-9 rounded-full px-4 text-[13px] font-medium text-[#2E3440] hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-foreground-soft dark:hover:bg-muted"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className="h-9 rounded-full bg-[#C55051] px-[18px] text-[13px] font-semibold text-white hover:bg-[#B4413F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:opacity-60"
        >
          {busy ? "Declining…" : "Decline"}
        </button>
      </div>
    </form>
  );
}
