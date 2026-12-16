"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { ReadOnlyBanner } from "@/shared/components/settings/settings-parts";

// Stitch 22g's banner, over every section a non-lead can't change. Not over
// Labels: labels are the org's, and anyone may add one (17_labels BR-1).
export function SettingsBanner({ role }: { role: string | null }) {
  if (useSelectedLayoutSegment() === "labels") return null;
  return <ReadOnlyBanner role={role} />;
}
