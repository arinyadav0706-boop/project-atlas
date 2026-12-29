import { cn } from "@/shared/lib/utils";
import type { MaterialSymbolPath } from "./material-symbols.generated";

/**
 * An icon from material-symbols.generated.ts, named at the call site as
 * `ms.home` so each bundle carries only the icons its code names (PERF-18).
 * The value is the icon's path data.
 */
export type MaterialSymbolName = MaterialSymbolPath;

/**
 * A Material Symbols icon, drawn as the font would draw it at the same size.
 *
 * `name` carries the variant the screen used (`ms.grid_view_fill1_opsz22` for
 * "grid_view:fill=1,opsz=22"); see scripts/icons/build-material-symbols.py.
 */
export function MaterialSymbol({
  name,
  size = 20,
  className,
}: {
  name: MaterialSymbolName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 -960 960 960"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden
      focusable="false"
      className={cn("shrink-0", className)}
    >
      <path d={name} />
    </svg>
  );
}
