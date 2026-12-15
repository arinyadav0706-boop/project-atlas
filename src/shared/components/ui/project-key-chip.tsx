import { stableColour, stableTinted } from "@/shared/lib/stable-colour";
import { cn } from "@/shared/lib/utils";

export const TILE_KEY_LENGTH = 4;

const SIZES = {
  sm: "h-[18px] rounded px-1.5 text-micro",
  lg: "h-10 min-w-10 rounded-menu px-2 text-control",
  // Stitch 05: a 32px square in the key's colour at 12%, the key in that colour.
  tile: "h-8 min-w-8 rounded-lg px-1 font-mono text-xs",
  // The 36px round tile of a project's own header (Stitch 06).
  circle: "size-9 rounded-full font-mono text-sm",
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
  size?: "sm" | "lg" | "tile" | "circle";
  className?: string;
}) {
  return (
    <span
      title={size === "tile" || size === "circle" ? projectKey : undefined}
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-semibold",
        SIZES[size],
        size === "tile" || size === "circle"
          ? stableTinted(projectKey)
          : cn(stableColour(projectKey), "text-white"),
        // Four letters only fit the circle a size down.
        size === "circle" && projectKey.length > 3 && "text-[11px]",
        className,
      )}
    >
      {size === "tile" || size === "circle"
        ? projectKey.slice(0, TILE_KEY_LENGTH)
        : projectKey}
    </span>
  );
}
