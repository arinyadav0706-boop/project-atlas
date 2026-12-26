import { toast } from "@/shared/lib/toast";
import type { AttachmentDto } from "@/features/attachments/types/attachment.types";

// Delete with Undo (09_attachments UI, ADR-0089 §4). The server's delete also
// removes the blob (BR-6), so the Undo window is held here: the tile hides at
// once and the DELETE is sent when the toast closes. Undo before then simply
// never sends it. Leaving the issue keeps the timer running (this module
// outlives the section); closing the tab sends what is waiting with keepalive.
// Every failure leaves the file in place, never half-deleted.

// The toast closes after 8 s unless hovered; this only covers a toast that was
// never shown (the Toaster failed to load), so the delete still happens.
const FALLBACK_COMMIT_MS = 30_000;

type Listener = (event: { type: "restored"; attachment: AttachmentDto }) => void;

const pending = new Map<string, () => void>();
const listeners = new Set<Listener>();
let pagehideBound = false;

function emitRestored(attachment: AttachmentDto) {
  for (const listener of listeners) listener({ type: "restored", attachment });
}

function bindPagehide() {
  if (pagehideBound || typeof window === "undefined") return;
  pagehideBound = true;
  window.addEventListener("pagehide", () => {
    for (const commit of [...pending.values()]) commit();
  });
}

/** True while a file is hidden but not yet deleted on the server. */
export function isDeletePending(attachmentId: string): boolean {
  return pending.has(attachmentId);
}

/** A section re-shows a file that came back (Undo, or the delete failed). */
export function onAttachmentRestored(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function scheduleAttachmentDelete(attachment: AttachmentDto): void {
  bindPagehide();
  let settled = false;

  const commit = () => {
    if (settled) return;
    settled = true;
    clearTimeout(fallback);
    pending.delete(attachment.id);
    void fetch(`/api/attachments/${attachment.id}`, { method: "DELETE", keepalive: true })
      .then(async (res) => {
        if (res.ok) return;
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message ?? `Couldn't delete ${attachment.fileName}.`);
      })
      .catch((error: unknown) => {
        emitRestored(attachment);
        toast.error(error instanceof Error ? error.message : `Couldn't delete ${attachment.fileName}.`);
      });
  };

  const undo = () => {
    if (settled) {
      toast.info(`${attachment.fileName} was already deleted.`);
      return;
    }
    settled = true;
    clearTimeout(fallback);
    pending.delete(attachment.id);
    emitRestored(attachment);
  };

  const fallback = setTimeout(commit, FALLBACK_COMMIT_MS);
  pending.set(attachment.id, commit);
  toast.success(`${attachment.fileName} deleted`, {
    action: { label: "Undo", onClick: undo },
    onAutoClose: commit,
    onDismiss: commit,
  });
}
