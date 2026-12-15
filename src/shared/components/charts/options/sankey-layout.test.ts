import { describe, expect, it } from "vitest";
import { sankeyLayout, type SankeyBox } from "./sankey-layout";

const box: SankeyBox = { width: 400, height: 220, nodeWidth: 10, nodeGap: 10, left: 0, right: 0, top: 20 };

describe("sankeyLayout", () => {
  const nodes = [
    { id: "all", column: 0, value: 10 },
    { id: "a", column: 1, value: 6 },
    { id: "b", column: 1, value: 4 },
    { id: "empty", column: 1, value: 0 },
  ];
  const links = [
    { source: "all", target: "a", value: 6 },
    { source: "all", target: "b", value: 4 },
    { source: "all", target: "empty", value: 0 },
  ];

  it("uses one scale, set by the most crowded column", () => {
    const { nodes: out } = sankeyLayout(nodes, links, box);
    // Column 1 has two nodes and one gap: (200 - 10) / 10 = 19 per unit.
    const all = out.find((n) => n.id === "all")!;
    const a = out.find((n) => n.id === "a")!;
    const b = out.find((n) => n.id === "b")!;
    expect(a.height).toBeCloseTo(114);
    expect(b.height).toBeCloseTo(76);
    expect(all.height).toBeCloseTo(190);
    expect(b.y).toBeCloseTo(20 + 114 + 10);
  });

  it("drops zero nodes and links, and spreads columns across the width", () => {
    const { nodes: out, links: ribbons } = sankeyLayout(nodes, links, box);
    expect(out.map((n) => n.id)).toEqual(["all", "a", "b"]);
    expect(ribbons).toHaveLength(2);
    expect(out[0]!.x).toBe(0);
    expect(out[1]!.x).toBe(390);
  });

  it("stacks ribbons inside a node so their thicknesses add up", () => {
    const { links: ribbons } = sankeyLayout(nodes, links, box);
    const [toA, toB] = ribbons;
    expect(toA!.width + toB!.width).toBeCloseTo(190);
    // Centres: half of each ribbon below the node's top, one after the other.
    expect(toA!.y0).toBeCloseTo(20 + 57);
    expect(toB!.y0).toBeCloseTo(20 + 114 + 38);
    expect(toA!.path.startsWith("M10,77 C")).toBe(true);
  });

  it("returns nothing for no data", () => {
    expect(sankeyLayout([], [], box)).toEqual({ nodes: [], links: [] });
  });
});
