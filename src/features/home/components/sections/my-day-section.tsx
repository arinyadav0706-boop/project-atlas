import { MyDayService } from "@/features/my-day/services/my-day.service";
import { MyDayPanel } from "@/features/my-day/components/my-day-panel";
import type { Actor } from "@/shared/types/actor";

// My Day on Home (40_my_day BR-13, ADR-0093 §6): today's plan with its
// suggestions, read on the server; the panel takes it from there. Keyed by the
// day, so a new day starts a fresh panel.
export async function MyDaySection({ actor }: { actor: Actor }) {
  const day = await MyDayService.day(actor, "today");
  return <MyDayPanel key={day.date} initial={day} />;
}
