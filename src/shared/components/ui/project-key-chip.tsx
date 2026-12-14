import { stableColour } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";

/** A project's key on its own colour, the same on every screen. */
export function ProjectKeyChip({
  projectKey,
  size = "sm",
  className,
}: {
  projectKey: string;
  /** `sm` beside text, `lg` as the tile on a project card. */
  size?: "sm" | "lg";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-semibold text-white",
        size === "sm"
          ? "h-[18px] rounded px-1.5 text-micro"
          : "h-10 min-w-10 rounded-menu px-2 text-control",
        stableColour(projectKey),
        className,
      )}
    >
      {projectKey}
    </span>
  );
}
