import { redirect } from "next/navigation";
import { getActor } from "@/features/authentication/services/actor.service";
import { NotificationService } from "@/features/notifications/services/notification.service";
import { ProfileService } from "@/features/profile/services/profile.service";
import { Inbox } from "@/features/notifications/components/inbox";

export default async function NotificationsPage() {
  const actor = await getActor();
  if (!actor) redirect("/sign-in");

  const since = NotificationService.inboxSince();
  const [initial, summary, profile] = await Promise.all([
    NotificationService.list(actor, { since }),
    NotificationService.summary(actor, since),
    ProfileService.getMyProfile(actor),
  ]);
  return (
    <Inbox
      initial={initial}
      initialSummary={summary}
      since={since}
      notificationsEnabled={profile.notificationsEnabled}
    />
  );
}
