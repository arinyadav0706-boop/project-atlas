// The keyboard path through a chart's data (05_UI/03 rules 10 and 11, DSH-3).
// Canvas marks can't take focus, so a selectable chart takes ONE tab stop and
// the arrow keys move a cursor across its data: the same pattern as a
// listbox, without a tab stop per bar.

export type ChartKeyAction = { kind: "move"; index: number } | { kind: "select"; index: number } | { kind: "leave" };

/**
 * What a key does with the cursor at `current` (null before the first move)
 * over `count` data, or null when the key isn't the chart's, so the browser
 * keeps it (Tab, for one).
 */
export function chartKeyAction(key: string, current: number | null, count: number): ChartKeyAction | null {
  if (count <= 0) return null;
  const last = count - 1;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return { kind: "move", index: current === null ? 0 : Math.min(current + 1, last) };
    case "ArrowLeft":
    case "ArrowUp":
      return { kind: "move", index: current === null ? last : Math.max(current - 1, 0) };
    case "Home":
      return { kind: "move", index: 0 };
    case "End":
      return { kind: "move", index: last };
    case "Enter":
    case " ":
      return current === null ? { kind: "move", index: 0 } : { kind: "select", index: current };
    case "Escape":
      return current === null ? null : { kind: "leave" };
    default:
      return null;
  }
}
