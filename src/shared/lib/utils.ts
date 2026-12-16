import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge only knows Tailwind's built-in scale. Our type tokens
// (tailwind.config.ts → fontSize) are spelled `text-meta`, `text-body`…, which
// it would otherwise read as COLOURS — so `cn("text-meta", "text-muted-foreground")`
// silently dropped the size and the text rendered at the inherited 16px.
// A new named size, radius, shadow or height in the config needs adding here.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        { text: ["page-title", "section", "body", "control", "label", "meta", "micro"] },
      ],
      // Same reason: without these, `cn("rounded-card", "rounded-none")` keeps both.
      rounded: [{ rounded: ["badge", "chip", "control", "field", "menu", "card", "dialog"] }],
      shadow: [{ shadow: ["card", "pop", "overlay"] }],
      h: [{ h: ["toolbar", "row-comfy", "col-head", "ctl-md", "ctl-lg"] }],
      w: [{ w: ["rail", "rail-open"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
