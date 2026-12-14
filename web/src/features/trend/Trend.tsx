import { useEffect, useRef } from "react";
import { init, use } from "echarts/core";
import { LineChart } from "echarts/charts";
import { GridComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import type { Row } from "../../app/selection";
use([LineChart, GridComponent, SVGRenderer]);
export default function Trend({
  rows,
  year,
  onYear,
}: {
  rows: Row[];
  year: number;
  onYear: (year: number) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const callback = useRef(onYear);
  callback.current = onYear;
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const chart = init(node, undefined, { renderer: "svg" });
    chart.setOption({
      animation: false,
      grid: { left: 46, right: 22, top: 18, bottom: 34 },
      xAxis: {
        type: "category",
        data: rows.map((r) => String(r.year)),
        boundaryGap: false,
        axisLabel: { color: "#465a69", hideOverlap: true },
        axisTick: { show: false },
      },
      yAxis: {
        type: "value",
        axisLabel: { formatter: "{value}%", color: "#465a69" },
        splitLine: { lineStyle: { color: "#dde3e9" } },
      },
      series: [
        {
          type: "line",
          connectNulls: false,
          showAllSymbol: true,
          lineStyle: { color: "#0064e0", width: 2.5 },
          symbol: "circle",
          data: rows.map((r) => ({
            value: r.share_pct === null ? null : Number(r.share_pct),
            symbolSize: r.year === year ? 14 : 7,
            itemStyle: { color: r.year === year ? "#1c2b33" : "#0064e0" },
          })),
        },
      ],
    });
    chart.on("click", (e) => {
      if (rows[e.dataIndex]) callback.current(rows[e.dataIndex].year);
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(node);
    return () => {
      observer.disconnect();
      chart.dispose();
    };
  }, [rows, year]);
  return <div className="trend" aria-hidden="true" ref={root} />;
}
