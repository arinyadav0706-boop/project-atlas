"use client";

import { useRef, useState } from "react";
import { Bell } from "lucide-react";
import { ProfileCard } from "@/features/profile/components/profile-card";
import type { ProfileDto } from "@/features/profile/types/profile.types";
import { Switch } from "@/shared/components/ui/switch";
import { apiRequest } from "@/shared/lib/api-client";
import { toast } from "@/shared/lib/toast";

/** One switch for every in-app notification (BR-2). It saves itself. */
export function NotificationsCard({ profile }: { profile: ProfileDto }) {
  const [enabled, setEnabled] = useState(profile.notificationsEnabled);
  const [busy, setBusy] = useState(false);
  const wanted = useRef(enabled);
  const saving = useRef(false);

  async function onToggle(next: boolean) {
    setEnabled(next);
    wanted.current = next;
    // Flipped again before the last save came back: the loop below sends it
    // next, so the two can't arrive in the wrong order.
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    let saved = !next;
    try {
      while (saved !== wanted.current) {
        const value = wanted.current;
        await apiRequest<ProfileDto>("/api/users/me", {
          method: "PATCH",
          body: { notificationsEnabled: value },
        });
        saved = value;
      }
      toast.success(saved ? "Notifications on." : "Notifications off.");
    } catch (error) {
      wanted.current = saved;
      setEnabled(saved);
      toast.error(error instanceof Error ? error.message : "Couldn't update notifications.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <ProfileCard title="Notifications" icon={<Bell />} tone="orange" order={1}>
      <div className="flex items-center justify-between gap-6">
        <div>
          <p className="text-body font-medium text-foreground">In-app notifications</p>
          <p id="notifications-note" className="mt-0.5 text-control text-muted-foreground">
            Get notified about assignments, mentions, and status changes. When off, no new
            notifications are created for you.
          </p>
        </div>
        {/* Busy rather than disabled: a disabled switch fades on every flip and
            drops the keyboard focus. */}
        <Switch
          checked={enabled}
          onCheckedChange={onToggle}
          aria-busy={busy || undefined}
          aria-label="In-app notifications"
          aria-describedby="notifications-note"
        />
      </div>
    </ProfileCard>
  );
}
