"use client";

import { useState } from "react";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { PillSelect } from "@/shared/components/settings/settings-parts";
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
} from "@/features/public-api/components/developer-parts";
import {
  API_SCOPES,
  SCOPE_DESCRIPTION,
  type ApiScope,
} from "@/features/public-api/types/public-api.types";

export interface NewTokenInput {
  name: string;
  scopes: ApiScope[];
  expiresInDays: number | null;
}

/** 26b. Create stays off until there is a name and at least one scope. */
export function NewTokenDialog({
  open,
  busy,
  onClose,
  onCreate,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  /** Resolves true once created, so the name clears for the next one. */
  onCreate: (input: NewTokenInput) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiScope[]>(["issues:read"]);
  const [expiry, setExpiry] = useState("90");

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeButton={false}
        overlayClassName={DIALOG_OVERLAY}
        className={cn(DIALOG_SHELL, "w-[min(520px,94vw)]")}
      >
        <div className="flex items-center justify-between gap-4">
          <DialogTitle className={cn("text-lg font-semibold tracking-[-0.01em]", INK)}>
            New token
          </DialogTitle>
          <DialogClose aria-label="Close" className={DIALOG_CLOSE}>
            <MaterialSymbol name={ms.close} size={20} />
          </DialogClose>
        </div>
        <DialogDescription className="sr-only">
          It will be able to do what you can do, limited to the scopes you pick.
        </DialogDescription>

        <div>
          <label htmlFor="token-name" className={cn(DIALOG_LABEL, "mb-1.5")}>
            What is it for?
          </label>
          <input
            id="token-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder="Nightly export script"
            className={DIALOG_FIELD}
          />
        </div>

        <div>
          <p className={cn(DIALOG_LABEL, "mb-2")}>What can it do?</p>
          <CheckList
            name="Scopes"
            options={API_SCOPES}
            selected={scopes}
            onChange={setScopes}
            describe={SCOPE_DESCRIPTION}
          />
        </div>

        <div>
          <label htmlFor="token-expiry" className={cn(DIALOG_LABEL, "mb-1.5")}>
            Expires
          </label>
          <PillSelect
            id="token-expiry"
            value={expiry}
            onChange={(e) => setExpiry(e.target.value)}
            iconSize={18}
            className="w-full"
            iconClassName="right-3 text-[#5F6672] dark:text-muted-foreground"
            selectClassName={cn(DIALOG_FIELD, "rounded-xl pr-9")}
          >
            <option value="30">In 30 days</option>
            <option value="90">In 90 days</option>
            <option value="365">In a year</option>
            <option value="never">Never</option>
          </PillSelect>
        </div>

        <div className="mt-1 flex items-center justify-end gap-2.5">
          <button type="button" onClick={onClose} disabled={busy} className={DIALOG_CANCEL}>
            Cancel
          </button>
          <button
            type="button"
            className={DIALOG_PRIMARY}
            disabled={busy || !name.trim() || scopes.length === 0}
            onClick={async () => {
              const created = await onCreate({
                name: name.trim(),
                scopes,
                expiresInDays: expiry === "never" ? null : Number(expiry),
              });
              if (created) setName("");
            }}
          >
            Create token
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
