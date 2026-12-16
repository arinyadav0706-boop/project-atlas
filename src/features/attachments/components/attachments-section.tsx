"use client";

import { useRef, useState } from "react";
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
import type {
  AttachmentDto,
  AttachmentListDto,
} from "@/features/attachments/types/attachment.types";

// The Attachments panel on an issue (09_attachments.md). File picker + drag-drop
// upload, a bounded list, and RBAC-gated download/delete. Bytes never touch a
// public URL — download goes through the proxy route (ADR-0017). Bulk upload,
// previews, and versioning are documented seams, not built here. Drawn as
// Stitch 11's tiles.

const SHOWN = 4;
export function AttachmentsSection({
  issueId,
  initial,
}: {
  issueId: string;
  initial: AttachmentListDto;
}) {
  const [items, setItems] = useState<AttachmentDto[]>(initial.items);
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

  async function remove(id: string) {
    try {
      const res = await fetch(`/api/attachments/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Couldn't delete the file.");
      setItems((prev) => prev.filter((a) => a.id !== id));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't delete the file.");
    }
  }

  // 04_issues BR-15: four tiles, the rest behind "View all".
  const shown = expanded ? items : items.slice(0, SHOWN);
  const drawer = useIssueSurface() === "drawer";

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
              onDelete={() => remove(att.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function AttachmentTile({
  attachment,
  drawer,
  onDelete,
}: {
  attachment: AttachmentDto;
  /** Stitch 10's smaller tile: 12px in, a 32px grey box, a 12px name. */
  drawer: boolean;
  onDelete: () => void;
}) {
  const image = attachment.mimeType.startsWith("image/");
  const Icon = image ? ImageIcon : FileText;
  return (
    <li
      className={cn(
        "group/file flex min-w-0 items-center justify-between rounded-xl border border-border bg-surface",
        drawer ? "gap-2.5 p-3" : "gap-3 px-4 py-3",
      )}
    >
      <div className={cn("flex min-w-0 items-center", drawer ? "gap-2.5" : "gap-3")}>
        <span
          className={cn(
            "flex shrink-0 items-center justify-center rounded-lg text-muted-foreground",
            drawer ? "size-8 bg-muted" : "size-9 bg-surface-sunken",
          )}
        >
          {drawer ? (
            <MaterialSymbol name={image ? "image" : "description"} size={18} />
          ) : (
            <Icon className="size-[18px]" aria-hidden />
          )}
        </span>
        <div className="min-w-0">
          <p
            className={cn(
              "truncate text-foreground",
              drawer ? "text-[12px] font-medium" : "text-[13px] font-semibold",
            )}
            title={attachment.fileName}
          >
            {attachment.fileName}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {formatBytes(attachment.sizeBytes)} · {attachment.uploadedBy.name}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center">
        <a
          href={attachment.downloadUrl}
          className="rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          aria-label={`Download ${attachment.fileName}`}
        >
          {drawer ? <MaterialSymbol name="download" size={16} /> : <Download className="size-4" />}
        </a>
        {attachment.canDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:text-danger-ink focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus group-hover/file:opacity-100"
            aria-label={`Delete ${attachment.fileName}`}
          >
            {drawer ? <MaterialSymbol name="delete" size={16} /> : <Trash2 className="size-4" />}
          </button>
        )}
      </div>
    </li>
  );
}
