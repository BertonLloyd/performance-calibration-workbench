import type { Snapshot } from "./distribution"
import { gaugeStatus, severityLabel } from "./distribution"
import { formatPct, trimNum } from "./format"

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

const TONE: Record<string, string> = {
  bad: "#D94343",
  warn: "#D9822B",
  ok: "#1F8A5B",
  exempt: "#8C857A",
}

export function buildBarOption(snapshot: Snapshot, width: number): Record<string, unknown> {
  const depts = snapshot.departments
  const grades = snapshot.company.grades
  const categories = depts.map((dept) => dept.name)
  const lowToHigh = [...grades].reverse()
  const top = grades[0]
  const bottom = grades[grades.length - 1]
  const series = lowToHigh.map((grade, seriesIndex) => ({
    name: `${grade.name}档`,
    type: "bar",
    stack: "分布",
    barMaxWidth: 42,
    cursor: "pointer",
    emphasis: { focus: "none" },
    data: depts.map((dept) => {
      const slice = dept.grades.find((item) => item.id === grade.id)
      const pct = slice ? Math.round(slice.pct * 10) / 10 : 0
      let color = seriesIndex === lowToHigh.length - 1 ? "#1E3A5F" : seriesIndex === 0 ? "#7E9B8A" : "#D5CBBA"
      if (dept.exempt) color = "#C8C2B6"
      else if (slice?.isHighest && slice.violated) color = dept.severity === "bad" ? "#D94343" : "#D9822B"
      else if (slice?.isLowest && slice.violated) color = dept.severity === "bad" ? "#D94343" : "#D9822B"
      return { value: pct, itemStyle: { color } }
    }),
    markLine:
      seriesIndex === lowToHigh.length - 1
        ? {
            symbol: "none",
            animation: false,
            data: [
              bottom && bottom.minPct > 0
                ? {
                    yAxis: bottom.minPct,
                    label: {
                      formatter: `${bottom.name}档下限 ${trimNum(bottom.minPct)}%`,
                      position: "insideStartTop",
                      color: "#1F8A5B",
                      fontSize: 11,
                    },
                    lineStyle: { color: "#1F8A5B", type: "dashed", width: 1.5 },
                  }
                : null,
              top && top.maxPct < 100
                ? {
                    yAxis: Math.round((100 - top.maxPct) * 10) / 10,
                    label: {
                      formatter: `${top.name}档上限 ${trimNum(top.maxPct)}%`,
                      position: "insideEndBottom",
                      color: "#D94343",
                      fontSize: 11,
                    },
                    lineStyle: { color: "#D94343", width: 2 },
                  }
                : null,
            ].filter(Boolean),
          }
        : undefined,
  }))

  return {
    animation: false,
    color: ["#7E9B8A", "#D5CBBA", "#1E3A5F"],
    tooltip: {
      trigger: "axis",
      confine: true,
      backgroundColor: "#FFFcf8",
      borderColor: "#E4DCCF",
      textStyle: { color: "#243044", fontSize: 12 },
      extraCssText: "box-shadow: none; max-width: 280px; line-height: 1.35; padding: 6px 8px;",
      position: () => [8, 6],
      formatter: (params: unknown) => {
        const items = (Array.isArray(params) ? params : [params]) as { axisValue?: string }[]
        const deptName = items[0]?.axisValue ?? ""
        const dept = depts.find((item) => item.name === deptName)
        if (!dept) return ""
        const brief = dept.grades
          .map((slice) => `${escapeHtml(slice.name)}档 ${slice.count}人 ${formatPct(slice.pct)}`)
          .join(" · ")
        return `${escapeHtml(dept.name)} · ${severityLabel(dept.severity)}<br/>${brief}`
      },
    },
    grid: {
      left: 44,
      right: 16,
      top: 72,
      bottom: 52,
    },
    xAxis: {
      type: "category",
      data: categories,
      axisTick: { show: false },
      axisLine: { lineStyle: { color: "#E4DCCF" } },
      axisLabel: {
        interval: 0,
        color: (value: string) => {
          const name = String(value).split("\n")[0]
          const dept = depts.find((item) => item.name === name)
          return dept ? TONE[dept.severity] : "#243044"
        },
        fontSize: width < 560 ? 11 : 12,
        fontWeight: 700,
        lineHeight: 16,
        formatter: (value: string) => {
          const dept = depts.find((item) => item.name === value)
          if (!dept) return value
          if (dept.exempt) return `${value}\n小部门豁免`
          const lowest = dept.grades[dept.grades.length - 1]
          if (lowest && lowest.count === 0 && lowest.minCount > 0) return `${value}\n无低绩效`
          return value
        },
      },
    },
    yAxis: {
      type: "value",
      min: 0,
      max: 100,
      interval: 20,
      axisLabel: { formatter: "{value}%", color: "#6E675C", fontSize: 11 },
      splitLine: { lineStyle: { color: "#EFEAE2" } },
    },
    series,
  }
}

export function buildGaugeOption(snapshot: Snapshot): Record<string, unknown> {
  const status = gaugeStatus(snapshot)
  const color = status.tone === "ok" ? "#1F8A5B" : status.tone === "warn" ? "#D9822B" : "#D94343"
  return {
    animation: false,
    series: [
      {
        type: "gauge",
        min: 0,
        max: 100,
        startAngle: 200,
        endAngle: -20,
        radius: "94%",
        center: ["50%", "58%"],
        pointer: { show: true, width: 5, length: "62%", itemStyle: { color } },
        progress: { show: true, width: 14, roundCap: true, itemStyle: { color } },
        axisLine: { lineStyle: { width: 14, color: [[1, "#E7E1D6"]] } },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: false },
        anchor: { show: true, showAbove: true, size: 8, itemStyle: { color } },
        title: { show: false },
        detail: { show: false },
        data: [{ value: status.rate }],
      },
    ],
  }
}
