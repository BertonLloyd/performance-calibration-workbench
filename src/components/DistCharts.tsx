import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { BarChart, GaugeChart } from "echarts/charts"
import { GridComponent, MarkLineComponent, MarkPointComponent, TooltipComponent } from "echarts/components"
import * as echarts from "echarts/core"
import type { ECharts, EChartsCoreOption } from "echarts/core"
import { CanvasRenderer } from "echarts/renderers"
import { buildBarOption, buildGaugeOption } from "../lib/charts"
import type { Snapshot } from "../lib/distribution"
import { bottomShortPhrase, gaugeStatus, severityLabel, topExcessPhrase } from "../lib/distribution"

echarts.use([BarChart, GaugeChart, GridComponent, TooltipComponent, MarkLineComponent, MarkPointComponent, CanvasRenderer])

function useChart(option: Record<string, unknown> | null, onClick?: (name: string) => void) {
  const host = useRef<HTMLDivElement>(null)
  const chart = useRef<ECharts | null>(null)
  const clickRef = useRef(onClick)
  clickRef.current = onClick

  useLayoutEffect(() => {
    const node = host.current
    if (!node || !option) return
    const instance = chart.current ?? echarts.init(node, undefined, { renderer: "canvas" })
    chart.current = instance
    instance.setOption(option as EChartsCoreOption, { notMerge: true, lazyUpdate: false })
    instance.off("click")
    instance.on("click", (params: unknown) => {
      const item = params as { componentType?: string; name?: string }
      if (item.componentType === "series" && item.name) clickRef.current?.(item.name)
    })
    instance.resize()
  }, [option])

  useEffect(() => {
    const node = host.current
    if (!node) return
    const observer = new ResizeObserver(() => chart.current?.resize())
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(
    () => () => {
      chart.current?.dispose()
      chart.current = null
    },
    [],
  )

  return host
}

export function DistCharts({ snapshot, onDept }: { snapshot: Snapshot; onDept: (dept: string) => void }) {
  const [width, setWidth] = useState(0)
  const probe = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = probe.current
    if (!node) return
    const apply = () => setWidth(node.clientWidth)
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const barOption = useMemo(() => (width > 0 ? buildBarOption(snapshot, width) : null), [snapshot, width])
  const gaugeOption = useMemo(() => buildGaugeOption(snapshot), [snapshot])
  const barHost = useChart(barOption, onDept)
  const gaugeHost = useChart(gaugeOption)
  const status = gaugeStatus(snapshot)
  const tone = status.tone === "ok" ? "text-jade" : status.tone === "warn" ? "text-amberwarm" : "text-seal"
  const toneHex = status.tone === "ok" ? "#1F8A5B" : status.tone === "warn" ? "#D9822B" : "#D94343"
  const minWidth = snapshot.departments.length > 6 ? snapshot.departments.length * 72 : 0

  return (
    <section aria-label="部门分布偏离" className="mt-3 grid min-w-0 gap-3 lg:grid-cols-5">
      <article ref={probe} className="card min-w-0 max-w-full p-3 sm:p-4 lg:col-span-3">
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-base font-bold text-navy">各部门实际占比与红线</h2>
          <p className="text-xs text-[#5E584E]">点部门柱子可打开沟通话术</p>
        </div>
        <div className="overflow-x-auto">
          <div style={{ minWidth }}>
            <div ref={barHost} className="h-[360px] w-full" />
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          {(["bad", "warn", "ok", "exempt"] as const).map((item) => (
            <span key={item} className="inline-flex items-center gap-1 whitespace-nowrap">
              <i
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ background: item === "bad" ? "#D94343" : item === "warn" ? "#D9822B" : item === "ok" ? "#1F8A5B" : "#8C857A" }}
              />
              {severityLabel(item)}
            </span>
          ))}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[#5E584E]">
          柱子从下到上是低档到高档。绿色虚线是最低档下限，朱红实线以上才是最高档配额。柱子越过朱红线，就是高档超标。图表按校准后档位计算。
        </p>
      </article>
      <article className="card min-w-0 max-w-full p-3 sm:p-4 lg:col-span-2">
        <h2 className="text-base font-bold text-navy">全公司强制分布达成</h2>
        <div ref={gaugeHost} className="h-[200px] w-full" />
        <p className="text-center text-4xl font-extrabold tabular-nums leading-none" style={{ color: toneHex }} data-testid="gauge-rate">
          {status.rate}%
        </p>
        <p className={`mt-2 text-center text-lg font-bold ${tone}`} data-testid="gauge-status">
          {status.label}
        </p>
        <p className="mt-1 text-center text-sm text-[#5E584E]">
          {topExcessPhrase(snapshot)}，{bottomShortPhrase(snapshot)}
        </p>
        <p className="mt-2 text-center text-xs leading-relaxed text-[#5E584E]">
          仪表显示参与强制分布的部门里，已经落在红线内的比例。全部部门与全公司都达标时，才会变成翡翠绿。
        </p>
      </article>
    </section>
  )
}
