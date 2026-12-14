import Link from "next/link";
import { Code2, UserRound } from "lucide-react";
import { AccessCard } from "@/features/profile/components/access-card";
import { IdentityCard } from "@/features/profile/components/identity-card";
import { NotificationsCard } from "@/features/profile/components/notifications-card";
import type { ProfileDto } from "@/features/profile/types/profile.types";
import { Button } from "@/shared/components/ui/button";
import { PageHeader } from "@/shared/components/ui/page-header";

/** Screen 27 (16_profile.md). One narrow column: wide form fields are harder to fill. */
export function ProfileView({ profile }: { profile: ProfileDto }) {
  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      <PageHeader
        icon={<UserRound />}
        tone="personal"
        title="Profile"
        subtitle="Manage how you appear across EAGLES and your personal preferences."
        actions={
          // Tokens are personal, so Developer belongs beside the rest of a
          // person's own settings rather than in the admin console.
          <Button variant="outline" asChild>
            <Link href="/developer">
              <Code2 className="size-4" aria-hidden />
              Developer
            </Link>
          </Button>
        }
      />
      <IdentityCard profile={profile} />
      <NotificationsCard profile={profile} />
      <AccessCard profile={profile} />
    </div>
  );
}
