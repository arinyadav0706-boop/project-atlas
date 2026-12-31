import { describe, it, expect } from "vitest";
// eslint-disable-next-line no-restricted-imports -- test only: the SSR SVG renderer never ships in a bundle
import { SVGRenderer } from "echarts/renderers";
import { echarts } from "../echarts-core";
import { velocityOption } from "./velocity-option";
import { throughputOption } from "./throughput-option";
import { FALLBACK_CHART_THEME as theme } from "../chart-theme";
import type { EChartsOption } from "../echarts-core";

// UX-33: ECharts resolves a colour callback for a bar's resting style only.
// One left in `emphasis` reached the renderer as a function, so the SSR SVG's
// hover style carried the function's source text instead of a colour. Render
// both charts for real and check no callback leaks into the output.
echarts.use([SVGRenderer]);

function svgOf(option: EChartsOption): string {
  const chart = echarts.init(null, null, { renderer: "svg", ssr: true, width: 600, height: 300 });
  chart.setOption(option);
  const svg = chart.renderToSVGString();
  chart.dispose();
  return svg;
}

describe("bar hover fills render as colours (UX-33)", () => {
  it("Velocity", () => {
    const sprints = [
      { name: "S1", points: 34, issues: 5 },
      { name: "S2", points: 21, issues: 3 },
    ];
    expect(svgOf(velocityOption(sprints as Parameters<typeof velocityOption>[0], theme))).not.toMatch(/=>|function|dataIndex/);
  });

  it("Throughput", () => {
    const weeks = [
      { label: "1 Dec", completed: 4, partial: false },
      { label: "8 Dec", completed: 2, partial: true },
    ];
    expect(svgOf(throughputOption(weeks as Parameters<typeof throughputOption>[0], theme))).not.toMatch(/=>|function|dataIndex/);
  });
});
