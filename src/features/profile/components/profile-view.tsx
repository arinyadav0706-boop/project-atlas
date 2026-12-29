import Link from "next/link";
import { AccessCard } from "@/features/profile/components/access-card";
import { IdentityCard } from "@/features/profile/components/identity-card";
import { NotificationsCard } from "@/features/profile/components/notifications-card";
import type { ProfileDto } from "@/features/profile/types/profile.types";
import { MaterialSymbol } from "@/shared/components/icons/material-symbol";
import * as ms from "@/shared/components/icons/material-symbols.generated";

/**
 * Screen 27 (16_profile.md), ported from Stitch's code
 * (docs/05_UI/stitch/27-profile/code). One 720px column: wide form fields are
 * harder to fill.
 */
export function ProfileView({ profile }: { profile: ProfileDto }) {
  return (
    // py-7 on top of the shell's 24px gives Stitch's 52px above the title.
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-5 py-7 tabular-nums">
      <div className="mb-1 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-border text-chip-ink">
            <MaterialSymbol name={ms.person} size={20} />
          </div>
          <div>
            <h1 className="mb-0.5 text-[22px] font-semibold leading-[33px] tracking-[-0.01em] text-foreground">
              Profile
            </h1>
            <p className="text-[13px] text-muted-foreground">
              Manage how you appear across EAGLES and your personal preferences.
            </p>
          </div>
        </div>
        {/* Tokens are personal, so Developer belongs beside the rest of a
            person's own settings rather than in the admin console. */}
        <Link
          href="/developer"
          className="flex h-[34px] shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] font-medium text-foreground-soft transition-colors hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <MaterialSymbol name={ms.code} size={16} className="text-muted-foreground" />
          <span>Developer</span>
        </Link>
      </div>
      <IdentityCard profile={profile} />
      <NotificationsCard profile={profile} />
      <AccessCard profile={profile} />
    </div>
  );
}
