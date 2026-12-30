"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { ProfileCard } from "@/features/profile/components/profile-card";
import type { ProfileDto } from "@/features/profile/types/profile.types";
import {
  ALLOWED_AVATAR_MIME_TYPES,
  MAX_AVATAR_BYTES,
  MAX_AVATAR_MB,
} from "@/features/profile/validation/avatar.rules";
import { lazyModule } from "@/shared/lib/lazy-module";
import type { updateProfileSchema } from "@/features/profile/validation/profile.schemas";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";
import { apiRequest } from "@/shared/lib/api-client";
import { initialsOf } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";
import { toast } from "@/shared/lib/toast";

/** Who you are: photo, name, and the email you sign in with. */
export function IdentityCard({ profile }: { profile: ProfileDto }) {
  const router = useRouter();
  const { update: updateSession } = useSession();

  // The name and photo in the top bar come from the session (ADR-0027). The
  // argument matters: without one Auth.js only re-reads the current session, and
  // the server never reloads the name and avatar.
  async function refreshEverywhere() {
    // The change is already saved here, so a failed refresh isn't reported as a
    // failed save. The next page load catches up.
    await updateSession({}).catch(() => null);
    router.refresh();
  }

  return (
    <ProfileCard
      title="Identity"
      icon={<MaterialSymbol name={ms.person_fill1} size={20} />}
      tone="blue"
      order={0}
      gap="gap-5"
    >
      <AvatarField profile={profile} onChanged={refreshEverywhere} />
      <NameForm profile={profile} onSaved={refreshEverywhere} />
    </ProfileCard>
  );
}

function AvatarField({
  profile,
  onChanged,
}: {
  profile: ProfileDto;
  onChanged: () => Promise<void>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<HTMLButtonElement>(null);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    // Checked here for a quick answer; the server checks again (BR-4).
    if (!ALLOWED_AVATAR_MIME_TYPES.has(file.type)) {
      toast.error("Avatars must be a PNG, JPEG, WebP, or GIF image.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      toast.error(`Image is too large — the limit is ${MAX_AVATAR_MB} MB.`);
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/users/me/avatar", {
        method: "POST",
        body: form,
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(payload?.message ?? "Upload failed.");
      }
      const updated = (await response.json()) as ProfileDto;
      await loadImage(updated.avatarUrl);
      setAvatarUrl(updated.avatarUrl);
      await onChanged();
      toast.success("Avatar updated.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't upload your avatar.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await apiRequest<ProfileDto>("/api/users/me/avatar", {
        method: "DELETE",
      });
      // The button that was pressed is about to go, and the focus with it.
      uploadRef.current?.focus();
      setAvatarUrl(updated.avatarUrl);
      await onChanged();
      toast.success("Avatar removed.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Couldn't remove your avatar.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0">
        {avatarUrl ? (
          // A photo sits in a thin ring (27); initials fill the circle (27e, 27f).
          <div className="size-20 rounded-full border border-border bg-surface p-[3px]">
            {/* eslint-disable-next-line @next/next/no-img-element -- our own avatar route */}
            <img
              src={avatarUrl}
              alt={profile.name}
              className="block size-full rounded-full object-cover"
            />
          </div>
        ) : (
          <div
            role="img"
            aria-label={profile.name}
            // Stitch 27e's blue, not the name's colour.
            className="flex size-20 select-none items-center justify-center rounded-full bg-eagle text-[26px] font-semibold text-white"
          >
            {initialsOf(profile.name)}
          </div>
        )}
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white">
            <Loader2 className="size-6 animate-spin" aria-hidden />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex items-center gap-2">
          {/* `aria-disabled`: a disabled button would drop the keyboard focus. */}
          <button
            ref={uploadRef}
            type="button"
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
            className={cn(
              OUTLINE,
              "h-8 px-3.5 text-[13px] font-medium text-foreground-soft",
            )}
            onClick={() => !busy && inputRef.current?.click()}
          >
            {avatarUrl ? "Replace" : "Upload"}
          </button>
          {avatarUrl && (
            <button
              type="button"
              aria-disabled={busy || undefined}
              aria-label="Remove avatar"
              title="Remove avatar"
              className={cn(
                OUTLINE,
                "flex size-8 items-center justify-center text-muted-foreground",
              )}
              onClick={remove}
            >
              <MaterialSymbol name={ms.delete} size={16} />
            </button>
          )}
        </div>
        <span className="text-xs leading-[18px] text-muted-foreground">
          PNG, JPEG, WebP or GIF, up to {MAX_AVATAR_MB} MB.
        </span>
        <input
          ref={inputRef}
          type="file"
          accept={[...ALLOWED_AVATAR_MIME_TYPES].join(",")}
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Cleared so picking the same file again still counts as a change.
            event.target.value = "";
            if (file) void upload(file);
          }}
        />
      </div>
    </div>
  );
}

const OUTLINE =
  "rounded-full border border-border bg-surface transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus aria-disabled:opacity-50";
const LABEL = "text-[13px] font-medium text-foreground-soft";
const FIELD =
  "box-border h-[38px] w-full rounded-full border text-[13px] outline-none transition-colors";

/** Waits for the new photo, so the avatar doesn't fall back to initials in between. */
async function loadImage(src: string | null): Promise<void> {
  if (!src) return;
  const image = new Image();
  image.src = src;
  await image.decode().catch(() => {});
}

// The name rule is the route's zod schema. It loads just after the page, not
// with it (PERF-26); until then the field shows no error, which is right for
// the saved name it starts with, and a save waits for it.
const profileSchemas = lazyModule(() => import("@/features/profile/validation/profile.schemas"));

function nameError(schema: typeof updateProfileSchema | null, name: string): string | null {
  return !schema || schema.safeParse({ name }).success ? null : "Name must be 1–100 characters.";
}

function NameForm({
  profile,
  onSaved,
}: {
  profile: ProfileDto;
  onSaved: () => Promise<void>;
}) {
  const [savedName, setSavedName] = useState(profile.name);
  const [name, setName] = useState(profile.name);
  const [saving, setSaving] = useState(false);

  const [schema, setSchema] = useState<typeof updateProfileSchema | null>(null);
  useEffect(() => {
    let live = true;
    profileSchemas
      .load()
      .then((m) => live && setSchema(() => m.updateProfileSchema))
      .catch(() => {
        // Retried by the next save.
      });
    return () => {
      live = false;
    };
  }, []);

  const error = nameError(schema, name);
  const canSave = name.trim() !== savedName && !error;

  async function onSubmit(event: React.SubmitEvent) {
    event.preventDefault();
    if (!canSave || saving) return;
    const loaded = schema ?? (await profileSchemas.load()).updateProfileSchema;
    if (nameError(loaded, name)) {
      setSchema(() => loaded);
      return;
    }
    setSaving(true);
    const sent = name;
    try {
      const updated = await apiRequest<ProfileDto>("/api/users/me", {
        method: "PATCH",
        body: { name: sent.trim() },
      });
      setSavedName(updated.name);
      // Anything typed while it was saving stays, as a new unsaved change.
      setName((current) => (current === sent ? updated.name : current));
      await onSaved();
      toast.success("Name updated.");
    } catch (failure) {
      toast.error(
        failure instanceof Error ? failure.message : "Couldn't save your name.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="profile-name" className={LABEL}>
            Name
          </label>
          <input
            id="profile-name"
            type="text"
            autoComplete="name"
            value={name}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "profile-name-error" : undefined}
            className={cn(
              FIELD,
              "bg-surface px-4 text-foreground",
              // 27b and 27c: 2px Eagle Blue while editing, 1.5px red when wrong.
              error
                ? "border-[1.5px] border-danger px-[15.5px]"
                : "border-border focus:border-2 focus:border-eagle focus:px-[15px]",
            )}
          />
          {error && (
            <div
              id="profile-name-error"
              role="alert"
              className="flex items-center gap-1.5 text-xs text-danger-text"
            >
              <MaterialSymbol name={ms.error} size={15} className="text-danger" />
              <span>{error}</span>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="profile-email" className={LABEL}>
            Email
          </label>
          <div className="relative flex items-center">
            <MaterialSymbol
              name={ms.lock}
              size={16}
              className="pointer-events-none absolute left-3.5 text-muted-foreground"
            />
            {/* Disabled, so it is skipped by Tab; full strength, as it is there to be read. */}
            <input
              id="profile-email"
              type="email"
              value={profile.email}
              disabled
              aria-describedby="profile-email-note"
              className={cn(
                FIELD,
                "border-border bg-surface-sunken pl-[38px] pr-4 text-muted-foreground disabled:opacity-100",
              )}
            />
          </div>
          <span id="profile-email-note" className="text-xs leading-[18px] text-muted-foreground">
            Email is tied to your sign-in and can’t be changed here.
          </span>
        </div>
      </div>
      <div className="flex justify-end pt-1">
        <button
          type="submit"
          disabled={!canSave}
          aria-busy={saving || undefined}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-full px-[18px] text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2",
            canSave
              ? "bg-action-stitch-diagonal text-white"
              : "cursor-not-allowed border border-border bg-surface-sunken text-muted-foreground",
          )}
        >
          {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Save changes
        </button>
      </div>
    </form>
  );
}
