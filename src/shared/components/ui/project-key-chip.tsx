import { stableColour, stableTinted } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";

export const TILE_KEY_LENGTH = 4;

const SIZES = {
  sm: "h-[18px] rounded px-1.5 text-micro",
  lg: "h-10 min-w-10 rounded-menu px-2 text-control",
  // Stitch 05: a 32px square in the key's colour at 12%, the key in that colour.
  tile: "h-8 min-w-8 rounded-lg px-1 font-mono text-xs",
} as const;

/** A project's key on its own colour, the same on every screen. */
export function ProjectKeyChip({
  projectKey,
  size = "sm",
  className,
}: {
  projectKey: string;
  /** `sm` beside text, `lg` on its own. `tile` is the 32px square of the
      Projects page; it cuts a long key short, so show the key again when it
      has more than `TILE_KEY_LENGTH` characters. */
  size?: "sm" | "lg" | "tile";
  className?: string;
}) {
  return (
    <span
      title={size === "tile" ? projectKey : undefined}
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-semibold",
        SIZES[size],
        size === "tile" ? stableTinted(projectKey) : cn(stableColour(projectKey), "text-white"),
        className,
      )}
    >
      {size === "tile" ? projectKey.slice(0, TILE_KEY_LENGTH) : projectKey}
    </span>
  );
}
