"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Download, FileText, ImageIcon, X } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { formatBytes } from "@/features/issues/components/detail/detail-ui";
import type { AttachmentDto } from "@/features/attachments/types/attachment.types";

// The file viewer (09_attachments UI, ADR-0089). Images and PDFs render from
// the preview route, which inlines only bytes it has verified and sandboxes
// them; everything else gets a "no preview" state with Download. ← / → step
// through the issue's files, Esc closes (Radix), focus stays in the dialog.
// Loaded on first open so the issue page doesn't carry it.

export function AttachmentViewer({
  items,
  index,
  onIndexChange,
  onClose,
}: {
  items: AttachmentDto[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const current = items[index];
  const count = items.length;
  const go = (step: number) => {
    if (count > 1) onIndexChange((index + step + count) % count);
  };

  if (!current) return null;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeButton={false}
        className="flex h-[min(88vh,960px)] w-[calc(100vw-2rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0"
        onKeyDown={(e) => {
          // A PDF's own viewer keeps its arrow keys inside its frame, so
          // these only fire when focus is on the dialog's chrome.
          // Portals bubble React events to the section's ancestors; keep a
          // tablist up there from also seeing these.
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            e.stopPropagation();
            go(e.key === "ArrowLeft" ? -1 : 1);
          }
        }}
      >
        <header className="flex items-center justify-between gap-4 border-b border-border px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-muted-foreground">
              {current.previewKind === "image" ? (
                <ImageIcon className="size-[18px]" aria-hidden />
              ) : (
                <FileText className="size-[18px]" aria-hidden />
              )}
            </span>
            <div className="min-w-0">
              <DialogTitle className="truncate text-[15px] leading-5" title={current.fileName}>
                {current.fileName}
              </DialogTitle>
              <DialogDescription className="mt-0 text-[12px]">
                {formatBytes(current.sizeBytes)} · {current.uploadedBy.name}
                {count > 1 && (
                  <span className="tabular-nums">
                    {" "}
                    · {index + 1} of {count}
                  </span>
                )}
              </DialogDescription>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button asChild variant="outline" size="sm">
              <a href={current.downloadUrl} aria-label={`Download ${current.fileName}`}>
                <Download className="size-4" aria-hidden />
                Download
              </a>
            </Button>
            <DialogClose asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Close preview">
                <X className="size-4" aria-hidden />
              </Button>
            </DialogClose>
          </div>
        </header>

        <div className="relative flex min-h-0 flex-1 items-center justify-center bg-surface-sunken">
          {/* Keyed so a failed image's state never carries to the next file. */}
          <PreviewBody key={current.id} attachment={current} />
          {count > 1 && (
            <>
              <StepButton side="left" label="Previous file" onClick={() => go(-1)} />
              <StepButton side="right" label="Next file" onClick={() => go(1)} />
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function StepButton({
  side,
  label,
  onClick,
}: {
  side: "left" | "right";
  label: string;
  onClick: () => void;
}) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={
        "absolute top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface/95 text-foreground shadow-card transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus " +
        (side === "left" ? "left-4" : "right-4")
      }
    >
      <Icon className="size-5" aria-hidden />
    </button>
  );
}

function PreviewBody({ attachment }: { attachment: AttachmentDto }) {
  const [failed, setFailed] = useState(false);
  const { previewKind, previewUrl } = attachment;

  if (!previewKind || !previewUrl || failed) {
    return <NoPreview attachment={attachment} reason={failed ? "failed" : "type"} />;
  }
  if (previewKind === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a private, RBAC-gated route; next/image would proxy it through the optimiser and cache it.
      <img
        src={previewUrl}
        alt={attachment.fileName}
        onError={() => setFailed(true)}
        className="max-h-full max-w-full object-contain p-6"
      />
    );
  }
  // <object>, not a sandboxed <iframe>: Chrome refuses to run its PDF viewer
  // under the iframe sandbox attribute. The sandbox is the response's CSP
  // instead (BR-10), and the fallback shows if the browser has no viewer.
  return (
    <object
      data={previewUrl}
      type="application/pdf"
      aria-label={attachment.fileName}
      className="size-full"
    >
      <NoPreview attachment={attachment} reason="pdf" />
    </object>
  );
}

const REASONS = {
  type: "There's no preview for this kind of file.",
  pdf: "This browser can't show PDFs here.",
  failed: "This file couldn't be shown.",
} as const;

function NoPreview({
  attachment,
  reason,
}: {
  attachment: AttachmentDto;
  reason: keyof typeof REASONS;
}) {
  return (
    <div className="flex max-w-sm flex-col items-center gap-3 px-6 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl border border-border bg-surface text-muted-foreground">
        <FileText className="size-6" aria-hidden />
      </span>
      <div>
        <p className="text-[14px] font-semibold text-foreground">No preview</p>
        <p className="mt-1 text-[13px] text-muted-foreground">{REASONS[reason]}</p>
      </div>
      <Button asChild variant="gradient" size="sm">
        <a href={attachment.downloadUrl}>
          <Download className="size-4" aria-hidden />
          Download {formatBytes(attachment.sizeBytes)}
        </a>
      </Button>
    </div>
  );
}
