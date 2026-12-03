import type { Snapshot } from "../lib/distribution"
import { bottomShortPhrase, deviatePhrase, topExcessPhrase } from "../lib/distribution"
import { rulesFullLabel, rulesShortLabel } from "../lib/rules"
import type { DataMode, Rules } from "../lib/types"

export function KpiRow({ snapshot, rules, mode }: { snapshot: Snapshot; rules: Rules; mode: DataMode }) {
  const deviate = snapshot.deviatingDeptCount
  const top = snapshot.company.grades[0]
  const bottom = snapshot.company.grades[snapshot.company.grades.length - 1]
  const tone = deviate > 0 ? "text-seal" : "text-jade"
  const gapTone = (value: number) => (value > 0 ? "text-seal" : "text-jade")

  return (
    <section aria-label="分布预警" className="mt-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-[#5E584E]">
        <span className="whitespace-nowrap rounded-full bg-[#EFEAE2] px-2.5 py-1 text-navy">
          当前规则：{rulesFullLabel(rules)}
        </span>
        <span className="whitespace-nowrap">
          {mode === "builtin"
            ? "当前为 40 人演示，页面显示脱敏姓名"
            : `当前为本公司导入数据，共 ${snapshot.headcount} 人，页面显示表内原名`}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <article className="card p-3 sm:p-4" data-testid="kpi-headcount">
          <p className="text-sm text-[#5E584E]">参评总人数</p>
          <p className="mt-1 text-4xl font-extrabold tabular-nums leading-none text-navy">
            {snapshot.headcount}
            <span className="ml-1 text-base font-semibold">人</span>
          </p>
        </article>
        <article className="card p-3 sm:p-4" data-testid="kpi-deviating">
          <p className="text-sm text-[#5E584E]">分布超标部门数</p>
          <p className={`mt-1 text-4xl font-extrabold tabular-nums leading-none ${tone}`}>{deviate}</p>
          <p
            className={`mt-2 block rounded-md px-2 py-1 text-sm font-semibold leading-snug text-white ${deviate > 0 ? "bg-seal seal-pulse" : "bg-jade"}`}
          >
            {deviatePhrase(snapshot, rulesShortLabel(rules))}
          </p>
        </article>
        <article className="card p-3 sm:p-4" data-testid="kpi-top-excess">
          <p className="text-sm text-[#5E584E]">全公司 {top?.name ?? ""} 档超标人数</p>
          <p className={`mt-1 text-4xl font-extrabold tabular-nums leading-none ${gapTone(snapshot.topExcessPeople)}`}>
            {snapshot.topExcessPeople}
            <span className="ml-1 text-base font-semibold">人</span>
          </p>
          <p className="mt-2 whitespace-nowrap text-sm font-semibold">{topExcessPhrase(snapshot)}</p>
          {top && (
            <p className="mt-1 text-xs text-[#5E584E]">
              当前 {top.count} 人，上限 {top.maxCount} 人
            </p>
          )}
        </article>
        <article className="card p-3 sm:p-4" data-testid="kpi-bottom-short">
          <p className="text-sm text-[#5E584E]">待校准低绩效缺口</p>
          <p className={`mt-1 text-4xl font-extrabold tabular-nums leading-none ${gapTone(snapshot.bottomShortPeople)}`}>
            {snapshot.bottomShortPeople}
            <span className="ml-1 text-base font-semibold">人</span>
          </p>
          <p className="mt-2 whitespace-nowrap text-sm font-semibold">{bottomShortPhrase(snapshot)}</p>
          {bottom && (
            <p className="mt-1 text-xs text-[#5E584E]">
              当前 {bottom.count} 人，下限 {bottom.minCount} 人
            </p>
          )}
        </article>
      </div>
    </section>
  )
}
