"use client";

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { toast } from "@/shared/lib/toast";
import { Download, FileText, ImageIcon, Trash2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import {
  formatBytes,
  SECTION_ACTION,
  SectionLabel,
} from "@/features/issues/components/detail/detail-ui";
import { useIssueSurface } from "@/features/issues/components/detail/issue-surface";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  isDeletePending,
  onAttachmentRestored,
  scheduleAttachmentDelete,
} from "@/features/attachments/hooks/deferred-delete";
import type {
  AttachmentDto,
  AttachmentListDto,
} from "@/features/attachments/types/attachment.types";

const AttachmentViewer = lazy(() =>
  import("@/features/attachments/components/attachment-viewer").then((m) => ({ default: m.AttachmentViewer })),
);

// The Attachments panel on an issue (09_attachments.md). File picker + drag-drop
// upload, a bounded list, and RBAC-gated download/delete. Bytes never touch a
// public URL — download goes through the proxy route (ADR-0017). A tile opens
// the viewer; images show a thumbnail; delete offers Undo (ADR-0089). Bulk
// upload and versioning are documented seams, not built here. Drawn as
// Stitch 11's tiles.

const SHOWN = 4;
export function AttachmentsSection({
  issueId,
  initial,
}: {
  issueId: string;
  initial: AttachmentListDto;
}) {
  // A file deleted moments ago on another visit to this issue is still
  // waiting for its Undo window; it stays hidden.
  const [items, setItems] = useState<AttachmentDto[]>(() =>
    initial.items.filter((a) => !isDeletePending(a.id)),
  );
  const [viewing, setViewing] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const canUpload = initial.canUpload;
  const maxBytes = initial.maxUploadBytes;
  const maxMb = Math.floor(maxBytes / 1_000_000);

  async function uploadFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (list.length === 0 || uploading) return;
    setUploading(true);
    try {
      // Sequential keeps ordering deterministic and avoids a burst; the parallel
      // bulk path is a future optimization (ADR-0017 §5).
      for (const file of list) {
        // Reject oversize files instantly — the server enforces this too, but a
        // client pre-check avoids a doomed round-trip that the host would refuse
        // at the edge anyway (the bytes never fit through the upload path).
        if (file.size > maxBytes) {
          toast.error(`${file.name} is too large — the limit is ${maxMb} MB.`);
          continue;
        }
        const form = new FormData();
        form.append("file", file);
        const res = await fetch(`/api/issues/${issueId}/attachments`, {
          method: "POST",
          body: form,
        });
        if (!res.ok) {
          const message = await res
            .json()
            .then((b) => (b as { message?: string }).message)
            .catch(() => null);
          throw new Error(message ?? `Couldn't upload ${file.name}.`);
        }
        const created = (await res.json()) as AttachmentDto;
        setItems((prev) => [...prev, created]);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  // Undo, or a delete the server refused, puts the file back where it was.
  useEffect(
    () =>
      onAttachmentRestored(({ attachment }) => {
        if (attachment.issueId !== issueId) return;
        setItems((prev) =>
          prev.some((a) => a.id === attachment.id)
            ? prev
            : [...prev, attachment].sort(
                (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
              ),
        );
      }),
    [issueId],
  );

  function remove(attachment: AttachmentDto) {
    setItems((prev) => prev.filter((a) => a.id !== attachment.id));
    if (viewing === attachment.id) setViewing(null);
    scheduleAttachmentDelete(attachment);
  }

  // 04_issues BR-15: four tiles, the rest behind "View all".
  const shown = expanded ? items : items.slice(0, SHOWN);
  const drawer = useIssueSurface() === "drawer";
  // By id, so an upload or an Undo while it is open keeps the same file shown.
  const viewingIndex = viewing ? items.findIndex((a) => a.id === viewing) : -1;

  return (
    <section
      aria-labelledby="attachments-heading"
      onDragOver={(e) => {
        if (!canUpload) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        if (!canUpload) return;
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files.length) void uploadFiles(e.dataTransfer.files);
      }}
      className={cn(
        "-m-2 flex flex-col gap-3 rounded-xl p-2 transition-colors",
        dragOver && "bg-accent-tint ring-2 ring-accent/40",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        {/* Stitch 10: "ATTACHMENTS 2" at 12px, 0.05em. */}
        <SectionLabel className={drawer ? "text-[12px] tracking-[0.05em]" : undefined}>
          <span id="attachments-heading">Attachments</span>
          {items.length > 0 && <span className="tabular-nums"> {items.length}</span>}
        </SectionLabel>
        <div className="flex items-center gap-3">
          {uploading && <span className="text-[12px] text-muted-foreground">Uploading…</span>}
          {items.length > SHOWN && (
            // Stitch 11: "View all", regular weight.
            <button
              type="button"
              className={cn(SECTION_ACTION, "font-normal")}
              onClick={() => setExpanded((e) => !e)}
            >
              {expanded ? "Show fewer" : "View all"}
            </button>
          )}
          {/* Not in Stitch 11, which draws only the files: without it the
              page would have no way to add one. Drop works on the section. */}
          {canUpload && (
            <button
              type="button"
              className={SECTION_ACTION}
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              title={`Or drop files here. Up to ${maxMb} MB each.`}
            >
              + Add file
            </button>
          )}
          <input
            ref={inputRef}
            type="file"
            multiple
            aria-label="Upload files"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void uploadFiles(e.target.files);
            }}
          />
        </div>
      </div>

      {items.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          No files attached.{canUpload && " Drop files here, or use Add file."}
        </p>
      ) : (
        <ul className={cn("grid grid-cols-1 sm:grid-cols-2", drawer ? "gap-2.5" : "gap-4")}>
          {shown.map((att) => (
            <AttachmentTile
              key={att.id}
              attachment={att}
              drawer={drawer}
              onOpen={() => setViewing(att.id)}
              onDelete={() => remove(att)}
            />
          ))}
        </ul>
      )}
      {viewingIndex >= 0 && (
        <Suspense fallback={null}>
          <AttachmentViewer
            items={items}
            index={viewingIndex}
            onIndexChange={(i) => setViewing(items[i]?.id ?? null)}
            onClose={() => setViewing(null)}
          />
        </Suspense>
      )}
    </section>
  );
}

function AttachmentTile({
  attachment,
  drawer,
  onOpen,
  onDelete,
}: {
  attachment: AttachmentDto;
  /** Stitch 10's smaller tile: 12px in, a 32px grey box, a 12px name. */
  drawer: boolean;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const image = attachment.mimeType.startsWith("image/");
  const Icon = image ? ImageIcon : FileText;
  // The original, scaled by CSS: there is no thumbnail pipeline (ADR-0089), and
  // the preview route sends it only once the bytes prove it's an image.
  const [thumbFailed, setThumbFailed] = useState(false);
  const thumb = attachment.previewKind === "image" && attachment.previewUrl && !thumbFailed;
  return (
    <li
      className={cn(
        "group/file flex min-w-0 items-center justify-between rounded-xl border border-border bg-surface",
        drawer ? "gap-2.5 p-3" : "gap-3 px-4 py-3",
      )}
    >
      {/* The whole name area opens the viewer (I-12); Download and Delete
          stay separate controls beside it. */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${attachment.fileName}`}
        className={cn(
          "-m-1 flex min-w-0 flex-1 items-center rounded-lg p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
          drawer ? "gap-2.5" : "gap-3",
        )}
      >
        <span
          className={cn(
            "flex shrink-0 items-center justify-center overflow-hidden rounded-lg text-muted-foreground",
            drawer ? "size-8 bg-muted" : "size-9 bg-surface-sunken",
          )}
        >
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element -- a private, RBAC-gated route; next/image would proxy and cache it.
            <img
              src={attachment.previewUrl ?? undefined}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setThumbFailed(true)}
              className="size-full object-cover"
            />
          ) : drawer ? (
            <MaterialSymbol name={image ? ms.image : ms.description} size={18} />
          ) : (
            <Icon className="size-[18px]" aria-hidden />
          )}
        </span>
        {/* Spans, not <div>/<p>: a button may hold phrasing content only. */}
        <span className="block min-w-0">
          <span
            className={cn(
              "block truncate text-foreground",
              drawer ? "text-[12px] font-medium" : "text-[13px] font-semibold",
            )}
            title={attachment.fileName}
          >
            {attachment.fileName}
          </span>
          <span className="block text-[11px] text-muted-foreground">
            {formatBytes(attachment.sizeBytes)} · {attachment.uploadedBy.name}
          </span>
        </span>
      </button>
      <div className="flex shrink-0 items-center">
        <a
          href={attachment.downloadUrl}
          className="rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          aria-label={`Download ${attachment.fileName}`}
        >
          {drawer ? <MaterialSymbol name={ms.download} size={16} /> : <Download className="size-4" />}
        </a>
        {attachment.canDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:text-danger-ink focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus group-hover/file:opacity-100"
            aria-label={`Delete ${attachment.fileName}`}
          >
            {drawer ? <MaterialSymbol name={ms.delete} size={16} /> : <Trash2 className="size-4" />}
          </button>
        )}
      </div>
    </li>
  );
}
