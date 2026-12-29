import { File, Loader2, X } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import type {
  CommentAttachmentDto,
  CommentsVariant,
} from "@/features/comments/types/comment.types";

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

// Stitch 10b's chip is roomier and carries Material icons: a blue file, then
// a download mark. Its #8C919A size is 3:1 on the chip; it takes
// muted-foreground (UI-48).
const drawerChip =
  "inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-surface-sunken px-3 py-1.5";

/** A posted comment's files; each chip downloads through the RBAC-gated route. */
export function CommentFiles({
  files,
  variant = "page",
}: {
  files: CommentAttachmentDto[];
  variant?: CommentsVariant;
}) {
  if (files.length === 0) return null;
  const drawer = variant === "drawer";
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Files">
      {files.map((file) => (
        <li key={file.id} className="min-w-0 max-w-full">
          <a
            href={`/api/attachments/${file.id}/download`}
            className={cn(
              drawer ? drawerChip : chip,
              "hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
            )}
          >
            {drawer ? (
              <>
                <MaterialSymbol name={ms.description} size={16} className="text-eagle" />
                <span className="truncate font-mono text-[12px] font-medium text-foreground">
                  {file.fileName}
                </span>
                <span className="shrink-0 text-micro text-muted-foreground">
                  ({formatFileSize(file.sizeBytes)})
                </span>
                <MaterialSymbol name={ms.download} size={14} className="ml-0.5 text-muted-foreground" />
              </>
            ) : (
              <>
                <File className="size-[13px] shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate font-mono text-micro">{file.fileName}</span>
                <span className="shrink-0 text-micro text-muted-foreground">
                  ({formatFileSize(file.sizeBytes)})
                </span>
              </>
            )}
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
