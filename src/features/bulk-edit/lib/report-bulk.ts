import { toast } from "@/shared/lib/toast";

/**
 * The toast after a bulk write. Failures name the first three issues and why,
 * because a failure the user cannot see is one they will repeat (23_bulk_edit §5).
 */
export function reportBulk(
  done: number,
  verb: "updated" | "deleted",
  skipped: number,
  results: { key: string | null; outcome: string; message?: string }[],
) {
  const failed = results.filter((r) => r.outcome === "failed");
  const parts = [`${done} ${verb}`];
  if (skipped > 0) parts.push(`${skipped} unchanged`);
  if (failed.length === 0) {
    toast.success(parts.join(" · "));
    return;
  }
  parts.push(
    `${failed.length} couldn't be ${verb === "deleted" ? "deleted" : "changed"}`,
  );
  const named = failed
    .slice(0, 3)
    .map((r) => `${r.key ?? "An issue"}: ${r.message ?? "refused"}`)
    .join("\n");
  toast.warning(parts.join(" · "), { description: named });
}
