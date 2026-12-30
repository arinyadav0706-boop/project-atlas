"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import {
  signInWithCredentials,
  signInWithGoogle,
  signInWithMicrosoft,
} from "@/features/authentication/api/sign-in-actions";
import { credentialsSchema } from "@/features/authentication/validation/credentials.schema";
import { GoogleIcon, MicrosoftIcon } from "@/shared/components/brand/provider-icons";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { Button } from "@/shared/components/ui/button";
import { FieldError } from "@/shared/components/ui/field-error";
import { Input } from "@/shared/components/ui/input";

// Stitch's placeholder grey, lighter than our muted text.
const FIELD =
  "h-11 rounded-full px-4 text-body placeholder:text-[#737481] dark:placeholder:text-muted-foreground";
// Stitch 01's ink, a shade off our foreground.
const INK = "text-[#16181D] dark:text-foreground";
const LINK =
  "rounded-chip font-medium text-eagle hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";

// The email of the last try. A refusal changes the address, and Next builds the
// page again for it, so nothing kept inside the form would survive.
let lastTriedEmail = "";

/** Every way to sign in: Google, Microsoft, or a work email and password. */
export function SignInForm({ refused }: { refused: boolean }) {
  // Coming Back from Google can restore this page exactly as it was left, with a
  // button still spinning. Starting the forms again clears that.
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setVisit((n) => n + 1);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  return (
    <div key={visit}>
      <div className="space-y-2.5">
        <form action={signInWithGoogle}>
          <ProviderButton icon={<GoogleIcon className="size-4" />} label="Continue with Google" />
        </form>
        <form action={signInWithMicrosoft}>
          <ProviderButton
            icon={<MicrosoftIcon className="size-4" />}
            label="Continue with Microsoft"
          />
        </form>
      </div>

      <div className="my-4 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-hint">
        <span className="h-px flex-1 bg-border" aria-hidden />
        or
        <span className="h-px flex-1 bg-border" aria-hidden />
      </div>

      <PasswordForm refused={refused} />
    </div>
  );
}

function ProviderButton({ icon, label }: { icon: React.ReactNode; label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="outline"
      loading={pending}
      className="h-11 w-full gap-3 text-body"
    >
      {!pending && icon}
      {label}
    </Button>
  );
}

function PasswordForm({ refused }: { refused: boolean }) {
  // The email stays after a wrong password, and the password goes. Only after a
  // refusal, so signing out does not show the next person who was here. Not a
  // controlled field, which could wipe what the browser filled in before React
  // started.
  const [sentEmail, setSentEmail] = useState(() => (refused ? lastTriedEmail : ""));
  // Used once, so it can't turn up in front of somebody else later.
  useEffect(() => {
    lastTriedEmail = "";
  }, []);
  const [showPassword, setShowPassword] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    const parsed = credentialsSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (parsed.success) {
      lastTriedEmail = parsed.data.email;
      setSentEmail(parsed.data.email);
      setErrors({});
      return;
    }
    // Stops the server action too, so nothing is sent.
    event.preventDefault();
    const firstFor = (field: string) => parsed.error.issues.find((i) => i.path[0] === field)?.message;
    const emailError = firstFor("email");
    const passwordError = firstFor("password");
    setErrors({ email: emailError, password: passwordError });
    (emailError ? emailRef : passwordRef).current?.focus();
  }

  return (
    // `noValidate`: our own messages instead of the browser's bubbles.
    <form action={signInWithCredentials} onSubmit={onSubmit} noValidate className="space-y-3">
      <div>
        <label htmlFor="email" className={`mb-1.5 block text-label font-semibold ${INK}`}>
          Work email
        </label>
        <Input
          ref={emailRef}
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="name@company.com"
          defaultValue={sentEmail}
          onChange={() => setErrors((prev) => ({ ...prev, email: undefined }))}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "email-error" : undefined}
          className={FIELD}
        />
        <FieldError id="email-error">{errors.email}</FieldError>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <label htmlFor="password" className={`text-label font-semibold ${INK}`}>
            Password
          </label>
          {/* H-20: the answer, shown where it was asked, not a toast that
              vanishes. There is no self-service reset (an admin sets it). */}
          <button
            type="button"
            aria-expanded={forgotOpen}
            aria-controls="forgot-help"
            onClick={() => setForgotOpen((open) => !open)}
            className={`text-label ${LINK}`}
          >
            Forgot password?
          </button>
        </div>
        {forgotOpen && (
          <p id="forgot-help" className="mb-2 rounded-xl bg-surface-sunken px-3 py-2 text-label text-muted-foreground">
            Passwords are reset by your workspace administrator. Ask them to set a new one for you, or sign in with
            Google or Microsoft if your organization uses it.
          </p>
        )}
        <div className="relative">
          <Input
            ref={passwordRef}
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            onChange={() => setErrors((prev) => ({ ...prev, password: undefined }))}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={errors.password ? "password-error" : undefined}
            className={`${FIELD} pr-11`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((shown) => !shown)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-full text-hint transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <MaterialSymbol
              name={showPassword ? ms.visibility_off_opsz24 : ms.visibility_opsz24}
              size={18}
            />
          </button>
        </div>
        <FieldError id="password-error">{errors.password}</FieldError>
      </div>

      <SubmitButton />
    </form>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    // Stitch's flat blue, not the gradient: white on #276ECA already passes.
    <Button
      type="submit"
      loading={pending}
      className="h-11 w-full bg-eagle bg-none text-body font-medium shadow-sm hover:bg-eagle-hover hover:brightness-100"
    >
      Sign in
      {!pending && <MaterialSymbol name={ms.arrow_forward} size={18} />}
    </Button>
  );
}

export function AskAdmin() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-5 text-center text-body text-quiet">
      <p>
        Need access?{" "}
        <button
          type="button"
          aria-expanded={open}
          aria-controls="ask-admin-help"
          onClick={() => setOpen((o) => !o)}
          className={LINK}
        >
          Ask your EAGLES admin
        </button>
        .
      </p>
      {open && (
        <p id="ask-admin-help" className="mx-auto mt-2 max-w-[340px] text-label text-muted-foreground">
          Accounts are created by your workspace administrator. Ask them to add your work email, then sign in here.
        </p>
      )}
    </div>
  );
}
