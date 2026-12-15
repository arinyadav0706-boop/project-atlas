// Sankey layout for the Work flow card (ADR-0066). Pure: no DOM, no React.
//
// Why not ECharts: its Sankey is drawn on a canvas and exposes no ribbon
// geometry without internal models, and the card's dots ride that geometry.
// The layout is simple because the columns and their order are fixed: no
// crossing minimisation, nodes stacked top-down in the order given.

export interface SankeyNodeInput {
  id: string;
  column: number;
  value: number;
}

export interface SankeyLinkInput {
  source: string;
  target: string;
  value: number;
}

export interface SankeyNode extends SankeyNodeInput {
  x: number;
  y: number;
  height: number;
}

export interface SankeyLink extends SankeyLinkInput {
  /** Ribbon thickness; the ribbon is a stroke along `path`. */
  width: number;
  /** Centre line, a horizontal cubic Bézier. Dots ride it too. */
  path: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface SankeyBox {
  width: number;
  height: number;
  nodeWidth: number;
  nodeGap: number;
  /** Room left of the first column and right of the last, for labels. */
  left: number;
  right: number;
  top: number;
}

export function sankeyLayout(
  nodesIn: SankeyNodeInput[],
  linksIn: SankeyLinkInput[],
  box: SankeyBox,
): { nodes: SankeyNode[]; links: SankeyLink[] } {
  const nodesInput = nodesIn.filter((n) => n.value > 0);
  const linksInput = linksIn.filter((l) => l.value > 0);
  if (nodesInput.length === 0) return { nodes: [], links: [] };

  const columns = [...new Set(nodesInput.map((n) => n.column))].sort((a, b) => a - b);
  const inColumn = (c: number) => nodesInput.filter((n) => n.column === c);

  // One scale for every column, set by the most crowded one, so a value is
  // the same thickness wherever it appears.
  const available = box.height - box.top;
  const scale = Math.min(
    ...columns.map((c) => {
      const members = inColumn(c);
      const sum = members.reduce((n, m) => n + m.value, 0);
      return (available - box.nodeGap * (members.length - 1)) / sum;
    }),
  );

  const span = box.width - box.left - box.right - box.nodeWidth;
  const step = columns.length > 1 ? span / (columns.length - 1) : 0;
  const nodes: SankeyNode[] = [];
  columns.forEach((c, ci) => {
    let y = box.top;
    for (const n of inColumn(c)) {
      const height = n.value * scale;
      nodes.push({ ...n, x: box.left + ci * step, y, height });
      y += height + box.nodeGap;
    }
  });

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const order = new Map(nodes.map((n, i) => [n.id, i]));
  const live = linksInput.filter((l) => byId.has(l.source) && byId.has(l.target));

  // Ribbons leave a node in the order of their targets and enter in the order
  // of their sources; ties keep the input order (the caller's type order).
  const index = new Map(live.map((l, i) => [l, i]));
  const outOffset = new Map<SankeyLinkInput, number>();
  const inOffset = new Map<SankeyLinkInput, number>();
  for (const node of nodes) {
    let y = node.y;
    for (const l of live
      .filter((x) => x.source === node.id)
      .sort((a, b) => order.get(a.target)! - order.get(b.target)! || index.get(a)! - index.get(b)!)) {
      outOffset.set(l, y);
      y += l.value * scale;
    }
    y = node.y;
    for (const l of live
      .filter((x) => x.target === node.id)
      .sort((a, b) => order.get(a.source)! - order.get(b.source)! || index.get(a)! - index.get(b)!)) {
      inOffset.set(l, y);
      y += l.value * scale;
    }
  }

  const links: SankeyLink[] = live.map((l) => {
    const width = l.value * scale;
    const x0 = byId.get(l.source)!.x + box.nodeWidth;
    const x1 = byId.get(l.target)!.x;
    const y0 = outOffset.get(l)! + width / 2;
    const y1 = inOffset.get(l)! + width / 2;
    const xm = (x0 + x1) / 2;
    const r = (v: number) => Math.round(v * 100) / 100;
    return {
      ...l,
      width,
      x0,
      y0,
      x1,
      y1,
      path: `M${r(x0)},${r(y0)} C${r(xm)},${r(y0)} ${r(xm)},${r(y1)} ${r(x1)},${r(y1)}`,
    };
  });

  return { nodes, links };
}
