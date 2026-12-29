"use client";

import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { cn } from "@/shared/lib/utils";
import {
  CodeBlock,
  DIALOG_CLOSE,
  DIALOG_OVERLAY,
  DIALOG_PRIMARY,
  DIALOG_SHELL,
  INK,
  MUTED,
  NeverAgainNote,
} from "@/features/public-api/components/developer-parts";

/** What the one screen where a secret is visible shows (BR-4, BR-8). */
export type RevealedSecret =
  | { kind: "token"; name: string; secret: string }
  | { kind: "webhook"; url: string; secret: string };

/** 26c (a token) and 26e (a webhook's signing secret): shown once, never again. */
export function SecretOnce({ revealed, onClose }: { revealed: RevealedSecret; onClose: () => void }) {
  const token = revealed.kind === "token";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeButton={false}
        overlayClassName={DIALOG_OVERLAY}
        className={cn(DIALOG_SHELL, token ? "w-[min(520px,94vw)]" : "w-[min(560px,94vw)]")}
      >
        <DialogClose aria-label="Close" className={cn(DIALOG_CLOSE, "absolute right-5 top-5")}>
          <MaterialSymbol name={ms.close} size={20} />
        </DialogClose>
        <div className="flex items-center gap-3.5 pr-9">
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-xl",
              token
                ? "bg-[#EAF2FC] text-[#276ECA] dark:bg-cat-blue-tint dark:text-cat-blue-ink"
                : "bg-[#F1EDFB] text-[#7A5CD6] dark:bg-cat-violet-tint dark:text-cat-violet-ink",
            )}
          >
            <MaterialSymbol name={token ? ms.key : ms.webhook} size={20} />
          </span>
          <div className="min-w-0">
            <DialogTitle className={cn("text-lg font-semibold leading-[1.3]", INK)}>
              {token ? "Your new token" : "Webhook created"}
            </DialogTitle>
            <DialogDescription
              className={cn(
                "mt-0.5 truncate",
                MUTED,
                token ? "text-[13px]" : "font-mono text-xs",
              )}
            >
              {token ? revealed.name : revealed.url}
            </DialogDescription>
          </div>
        </div>

        {token ? (
          <>
            <CodeBlock
              value={revealed.secret}
              label="token"
              className="rounded-xl py-3 pl-4 pr-3.5"
              codeClassName="overflow-hidden text-ellipsis text-white"
            />
            <NeverAgainNote>
              Copy this now — it will never be shown again. If you lose it, revoke this one
              and create another.
            </NeverAgainNote>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <p className={cn("text-[13px] font-semibold", INK)}>Signing secret</p>
              <CodeBlock
                value={revealed.secret}
                label="signing secret"
                className="rounded-xl py-2.5 pl-4 pr-3"
                codeClassName="overflow-hidden text-ellipsis text-white"
              />
              <NeverAgainNote compact>Copy this now — it will never be shown again.</NeverAgainNote>
            </div>
            <div className="flex flex-col gap-2">
              <p className={cn("text-[13px] font-semibold", INK)}>Check that a request is from us</p>
              <p className={cn("text-[13px] leading-normal", MUTED)}>
                HMAC-SHA256 over the timestamp, a dot and the raw body, using this secret.
                Compare it with the signature header.
              </p>
              <pre className="overflow-x-auto rounded-xl bg-[#16181D] px-4 py-3.5 font-mono text-xs leading-[1.65] text-[#E6E8EC] dark:bg-black/40 dark:ring-1 dark:ring-border">
                {`signed = X-Eagles-Timestamp + "." + body\nexpected = hmac_sha256(secret, signed)\nexpected == X-Eagles-Signature`}
              </pre>
            </div>
          </>
        )}

        <div className="mt-1 flex justify-end">
          <button type="button" onClick={onClose} className={DIALOG_PRIMARY}>
            I&apos;ve copied it
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
