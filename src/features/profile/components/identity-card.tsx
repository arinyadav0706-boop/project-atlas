"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Loader2, Lock, Trash2, UserRound } from "lucide-react";
import { ProfileCard } from "@/features/profile/components/profile-card";
import type { ProfileDto } from "@/features/profile/types/profile.types";
import {
  ALLOWED_AVATAR_MIME_TYPES,
  MAX_AVATAR_BYTES,
  MAX_AVATAR_MB,
} from "@/features/profile/validation/avatar.rules";
import { updateProfileSchema } from "@/features/profile/validation/profile.schemas";
import { UserAvatar } from "@/shared/components/ui/avatar";
import { Button } from "@/shared/components/ui/button";
import { FieldError } from "@/shared/components/ui/field-error";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { apiRequest } from "@/shared/lib/api-client";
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
    <ProfileCard title="Identity" icon={<UserRound />} tone="blue" order={0}>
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
      const response = await fetch("/api/users/me/avatar", { method: "POST", body: form });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(payload?.message ?? "Upload failed.");
      }
      const updated = (await response.json()) as ProfileDto;
      await loadImage(updated.avatarUrl);
      setAvatarUrl(updated.avatarUrl);
      await onChanged();
      toast.success("Avatar updated.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't upload your avatar.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await apiRequest<ProfileDto>("/api/users/me/avatar", { method: "DELETE" });
      // The button that was pressed is about to go, and the focus with it.
      uploadRef.current?.focus();
      setAvatarUrl(updated.avatarUrl);
      await onChanged();
      toast.success("Avatar removed.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't remove your avatar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0 rounded-full border border-border p-0.5">
        <UserAvatar
          name={profile.name}
          src={avatarUrl}
          alt={profile.name}
          className="size-20 text-2xl"
        />
        {busy && (
          <span className="absolute inset-0.5 flex items-center justify-center rounded-full bg-black/45 text-white">
            <Loader2 className="size-6 animate-spin" aria-hidden />
          </span>
        )}
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {/* `aria-disabled`: a disabled button would drop the keyboard focus. */}
          <Button
            ref={uploadRef}
            variant="outline"
            size="sm"
            type="button"
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
            className="aria-disabled:opacity-50"
            onClick={() => !busy && inputRef.current?.click()}
          >
            {avatarUrl ? "Replace" : "Upload"}
          </Button>
          {avatarUrl && (
            <Button
              variant="outline"
              size="icon-sm"
              type="button"
              aria-disabled={busy || undefined}
              className="aria-disabled:opacity-50"
              aria-label="Remove avatar"
              title="Remove avatar"
              onClick={remove}
            >
              <Trash2 className="size-4 text-muted-foreground" aria-hidden />
            </Button>
          )}
        </div>
        <p className="mt-2 text-meta text-muted-foreground">
          PNG, JPEG, WebP or GIF, up to {MAX_AVATAR_MB} MB.
        </p>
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

/** Waits for the new photo, so the avatar doesn't fall back to initials in between. */
async function loadImage(src: string | null): Promise<void> {
  if (!src) return;
  const image = new Image();
  image.src = src;
  await image.decode().catch(() => {});
}

function NameForm({ profile, onSaved }: { profile: ProfileDto; onSaved: () => Promise<void> }) {
  const [savedName, setSavedName] = useState(profile.name);
  const [name, setName] = useState(profile.name);
  const [saving, setSaving] = useState(false);

  const error = updateProfileSchema.safeParse({ name }).success
    ? null
    : "Name must be 1–100 characters.";
  const canSave = name.trim() !== savedName && !error;

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSave || saving) return;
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
      toast.error(failure instanceof Error ? failure.message : "Couldn't save your name.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-5 space-y-4">
      <div>
        <Label htmlFor="profile-name">Name</Label>
        <Input
          id="profile-name"
          inputSize="lg"
          autoComplete="name"
          value={name}
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "profile-name-error" : undefined}
        />
        <FieldError id="profile-name-error">{error}</FieldError>
      </div>
      <div>
        <Label htmlFor="profile-email">Email</Label>
        <div className="relative">
          <Lock
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          {/* Full strength rather than faded: it is there to be read. */}
          <Input
            id="profile-email"
            inputSize="lg"
            value={profile.email}
            disabled
            aria-describedby="profile-email-note"
            className="bg-surface-sunken pl-9 text-muted-foreground disabled:opacity-100"
          />
        </div>
        <p id="profile-email-note" className="mt-1.5 text-meta text-muted-foreground">
          Email is tied to your sign-in and can’t be changed here.
        </p>
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={saving} disabled={!canSave}>
          Save changes
        </Button>
      </div>
    </form>
  );
}
