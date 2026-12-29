"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { toast } from "@/shared/lib/toast";
import { lazyResolver } from "@/shared/lib/lazy-resolver";
import type {
  inviteUserSchema,
  InviteUserInput,
} from "@/features/user-management/validation/user-management.schemas";
import { apiRequest, ApiRequestError } from "@/shared/lib/api-client";
import { cn } from "@/shared/lib/utils";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { PillSelect } from "@/shared/components/settings/settings-parts";
import { FieldError } from "@/features/admin/components/admin-parts";
import type { ManagedUserDto } from "@/features/user-management/types/user-management.types";

// Stitch 24c: 40px fields at radius 12, #E3E5E9 edges.
const FIELD =
  "h-10 w-full rounded-xl border border-[#E3E5E9] bg-surface px-3.5 text-sm text-[#16181D] outline-none focus-visible:border-[#2F7EDA] focus-visible:ring-2 focus-visible:ring-focus/30 aria-[invalid=true]:border-[1.5px] aria-[invalid=true]:border-[#E8706E] dark:border-border dark:text-foreground";
const LABEL = "mb-1.5 block text-[13px] font-medium text-[#16181D] dark:text-foreground";
const HELP = "mt-1.5 text-xs leading-[1.4] text-[#6B6D7C] dark:text-muted-foreground";

// The schema (and zod) loads apart from the dialog, starting when it first opens (PERF-26).
const resolver = lazyResolver(() =>
  Promise.all([
    import("@hookform/resolvers/zod"),
    import("@/features/user-management/validation/user-management.schemas"),
  ]).then(([{ zodResolver }, { inviteUserSchema: schema }]) => zodResolver(schema)),
);

// The server's refusals that belong under Email rather than in a toast: the
// domain allow-list (BR-3) and an address already in use (BR-2).
function isEmailRefusal(error: unknown): error is ApiRequestError {
  return (
    error instanceof ApiRequestError &&
    ((error.status === 422 && /email domain/i.test(error.message)) || error.status === 409)
  );
}

// Opened by `InviteUserButton`, which owns the button and loads this apart
// from the page (PERF-21).
export function InviteUserDialog({
  open,
  onOpenChange: setOpen,
  onInvited,
  returnFocusTo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInvited: () => void;
  /** The button that opened it: focus goes back there, as DialogTrigger did. */
  returnFocusTo: React.RefObject<HTMLButtonElement | null>;
}) {
  const [submitting, setSubmitting] = useState(false);
  const form = useForm<z.input<typeof inviteUserSchema>, unknown, InviteUserInput>({
    resolver,
    defaultValues: { email: "", name: "", orgRole: "MEMBER" },
  });
  useEffect(() => resolver.whenIdle(), []);
  const errors = form.formState.errors;

  async function onSubmit(input: InviteUserInput) {
    setSubmitting(true);
    try {
      const user = await apiRequest<ManagedUserDto>("/api/admin/users", {
        method: "POST",
        body: input,
      });
      toast.success(`Invited ${user.name}`);
      setOpen(false);
      form.reset();
      onInvited();
    } catch (error) {
      if (isEmailRefusal(error)) {
        form.setError("email", { type: "server", message: error.message }, { shouldFocus: true });
      } else {
        toast.error(error instanceof Error ? error.message : "Could not invite the user.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const emailField = form.register("email");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) form.reset();
      }}
    >
      <DialogContent
        onCloseAutoFocus={(event) => {
          const button = returnFocusTo.current;
          if (!button) return;
          event.preventDefault();
          button.focus();
        }}
        closeButton={false}
        overlayClassName="bg-[rgba(0,0,0,0.24)]"
        className="w-[min(480px,94vw)] max-w-none rounded-[28px] border-0 bg-surface p-6 shadow-[0_20px_48px_rgba(16,24,40,0.18)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <DialogTitle className="text-[19px] font-bold leading-[1.3] tracking-normal text-[#16181D] dark:text-foreground">
              Invite user
            </DialogTitle>
            <DialogDescription className="mt-1 text-[13px] leading-[1.4] text-[#6B6D7C] dark:text-muted-foreground">
              They join your organization the first time they sign in.
            </DialogDescription>
          </div>
          <DialogClose
            aria-label="Close"
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-[#6B6D7C] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus dark:text-muted-foreground dark:hover:bg-muted"
          >
            <MaterialSymbol name={ms.close} size={20} />
          </DialogClose>
        </div>

        <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
          <div className="mt-5 flex flex-col gap-4">
            <div>
              <label htmlFor="invite-name" className={LABEL}>
                Name
              </label>
              <input
                id="invite-name"
                autoFocus
                className={FIELD}
                aria-invalid={Boolean(errors.name)}
                {...form.register("name")}
              />
              <FieldError message={errors.name?.message} />
            </div>
            <div>
              <label htmlFor="invite-email" className={LABEL}>
                Email
              </label>
              <input
                id="invite-email"
                type="email"
                className={FIELD}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? "invite-email-error" : undefined}
                {...emailField}
                onChange={(e) => {
                  // A refusal is about the address it was given; a new one
                  // gets a fresh try.
                  if (errors.email?.type === "server") form.clearErrors("email");
                  void emailField.onChange(e);
                }}
              />
              <FieldError id="invite-email-error" message={errors.email?.message} />
            </div>
            <div>
              <label htmlFor="invite-role" className={LABEL}>
                Org role
              </label>
              <PillSelect
                id="invite-role"
                className="w-full"
                icon={ms.expand_more}
                iconSize={18}
                iconClassName="right-3 text-[#6B6D7C] dark:text-muted-foreground"
                selectClassName={cn(FIELD, "rounded-xl pr-9")}
                {...form.register("orgRole")}
              >
                <option value="MEMBER">Member</option>
                <option value="ADMIN">Admin</option>
              </PillSelect>
              <p className={HELP}>
                Admins can manage the whole organization and act as lead on every project.
              </p>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-end gap-2">
            <DialogClose
              type="button"
              disabled={submitting}
              className="h-9 rounded-full border border-[#E3E5E9] bg-surface px-4 text-[13px] font-medium text-[#16181D] transition-colors hover:bg-[#F1F3F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60 dark:border-border dark:text-foreground dark:hover:bg-muted"
            >
              Cancel
            </DialogClose>
            <button
              type="submit"
              disabled={submitting || Boolean(errors.email)}
              className={cn(
                "h-9 rounded-full px-[18px] text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2",
                submitting || errors.email
                  ? "cursor-not-allowed bg-[#E3E5E9] text-[#8C919D] dark:bg-muted dark:text-muted-foreground"
                  : "bg-[#2373CF] text-white hover:bg-[#1F63B8]",
              )}
            >
              {submitting ? "Sending…" : "Send invite"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
