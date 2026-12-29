"use client";

import { useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { cn } from "@/shared/lib/utils";
import {
  CheckList,
  DIALOG_CANCEL,
  DIALOG_CLOSE,
  DIALOG_FIELD,
  DIALOG_LABEL,
  DIALOG_OVERLAY,
  DIALOG_PRIMARY,
  DIALOG_SHELL,
  INK,
  MUTED,
} from "@/features/public-api/components/developer-parts";
import {
  EVENT_DESCRIPTION,
  WEBHOOK_EVENTS,
  type WebhookEvent,
} from "@/features/public-api/types/public-api.types";

// Stitch draws no New webhook dialog; this one is 26b's shape (UI-75).
export function NewWebhookDialog({
  open,
  busy,
  onClose,
  onCreate,
  initial,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  /** Resolves true once created, so the URL clears for the next one. */
  onCreate: (input: { url: string; events: WebhookEvent[] }) => Promise<boolean>;
  /** An existing webhook to edit (S-19); mount with a key per webhook. */
  initial?: { url: string; events: WebhookEvent[] };
}) {
  const editing = initial !== undefined;
  const [url, setUrl] = useState(initial?.url ?? "");
  const [events, setEvents] = useState<WebhookEvent[]>(initial?.events ?? ["issue.created"]);
  const unchanged =
    editing &&
    url.trim() === initial.url &&
    events.length === initial.events.length &&
    events.every((e) => initial.events.includes(e));

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeButton={false}
        overlayClassName={DIALOG_OVERLAY}
        className={cn(DIALOG_SHELL, "w-[min(520px,94vw)]")}
      >
        <div className="flex items-center justify-between gap-4">
          <DialogTitle className={cn("text-lg font-semibold tracking-[-0.01em]", INK)}>
            {editing ? "Edit webhook" : "New webhook"}
          </DialogTitle>
          <DialogClose aria-label="Close" className={DIALOG_CLOSE}>
            <MaterialSymbol name={ms.close} size={20} />
          </DialogClose>
        </div>
        <DialogDescription className="sr-only">
          We&apos;ll POST a signed JSON body to this URL when a subscribed event happens.
          {editing && " The signing secret stays the same."}
        </DialogDescription>

        <div>
          <label htmlFor="hook-url" className={cn(DIALOG_LABEL, "mb-1.5")}>
            Endpoint URL
          </label>
          <input
            id="hook-url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/hooks/eagles"
            className={cn(DIALOG_FIELD, "font-mono text-xs")}
          />
          <p className={cn("mt-1.5 text-xs", MUTED)}>
            Must be reachable from the internet — private and local addresses are refused.
          </p>
        </div>

        <div>
          <p className={cn(DIALOG_LABEL, "mb-2")}>Which events?</p>
          <CheckList
            name="Events"
            options={WEBHOOK_EVENTS}
            selected={events}
            onChange={setEvents}
            describe={EVENT_DESCRIPTION}
          />
        </div>

        <div className="mt-1 flex items-center justify-end gap-2.5">
          <button type="button" onClick={onClose} disabled={busy} className={DIALOG_CANCEL}>
            Cancel
          </button>
          <button
            type="button"
            className={DIALOG_PRIMARY}
            disabled={busy || !url.trim() || events.length === 0 || unchanged}
            onClick={async () => {
              if ((await onCreate({ url: url.trim(), events })) && !editing) setUrl("");
            }}
          >
            {editing ? "Save changes" : "Create webhook"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
