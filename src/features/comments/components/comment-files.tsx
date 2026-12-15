import { File, Loader2, X } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import type { CommentAttachmentDto } from "@/features/comments/types/comment.types";

// The file chips of Stitch 11 / 10b: mono name, then "(1.8 MB)" (BR-10).

// Same arithmetic as the Attachments section, so one file never shows two
// different sizes on the same page.
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const chip =
  "inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-surface-sunken px-2.5 py-1 text-meta text-foreground-soft";

/** A posted comment's files; each chip downloads through the RBAC-gated route. */
export function CommentFiles({ files }: { files: CommentAttachmentDto[] }) {
  if (files.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Files">
      {files.map((file) => (
        <li key={file.id} className="min-w-0 max-w-full">
          <a
            href={`/api/attachments/${file.id}/download`}
            className={cn(
              chip,
              "hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
            )}
          >
            <File className="size-[13px] shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate font-mono text-micro">{file.fileName}</span>
            <span className="shrink-0 text-micro text-muted-foreground">
              ({formatFileSize(file.sizeBytes)})
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** A file in the composer: uploading, or uploaded and removable until posted. */
export function PendingFileChip({
  fileName,
  sizeBytes,
  uploading,
  onRemove,
}: {
  fileName: string;
  sizeBytes: number;
  uploading: boolean;
  onRemove: () => void;
}) {
  return (
    <span className={chip}>
      {uploading ? (
        <Loader2
          className="size-[13px] shrink-0 animate-spin text-muted-foreground"
          aria-hidden
        />
      ) : (
        <File className="size-[13px] shrink-0 text-muted-foreground" aria-hidden />
      )}
      <span className="truncate font-mono text-micro">{fileName}</span>
      <span className="shrink-0 text-micro text-muted-foreground">
        {uploading ? "Uploading…" : `(${formatFileSize(sizeBytes)})`}
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${fileName}`}
        className="-mr-1 shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <X className="size-3" aria-hidden />
      </button>
    </span>
  );
}
