import { cn } from "@/shared/lib/utils";
import { MATERIAL_SYMBOLS } from "./material-symbols.generated";

export type MaterialSymbolName = keyof typeof MATERIAL_SYMBOLS;

/**
 * A Material Symbols icon, drawn as the font would draw it at the same size.
 *
 * `name` carries the variant the screen used ("grid_view:fill=1,opsz=22"); see
 * scripts/icons/build-material-symbols.py.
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
      <path d={MATERIAL_SYMBOLS[name]} />
    </svg>
  );
}
