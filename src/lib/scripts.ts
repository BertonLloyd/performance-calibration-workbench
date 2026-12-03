import type { GroupSnapshot } from "./distribution"
import { formatPct, trimNum } from "./format"
import { rulesFullLabel } from "./rules"
import type { Suggestion } from "./suggest"
import type { Employee, Rules } from "./types"

export function buildManagerScript(input: {
  dept: GroupSnapshot
  rules: Rules
  suggestions: Suggestion[]
  names: Record<string, string>
}): string {
  const { dept, rules, suggestions, names } = input
  const top = dept.grades[0]
  const bottom = dept.grades[dept.grades.length - 1]
  const topText = top
    ? `${top.name}档上限为 ${trimNum(top.maxPct)}%（最多 ${top.maxCount} 人），目前 ${top.count} 人、占比 ${formatPct(top.pct)}${
        top.overPeople > 0 ? `，超出 ${top.overPeople} 人、高出红线 ${trimNum(top.violationPp)} 个百分点` : "，未超出上限"
      }。`
    : ""
  const bottomText = bottom
    ? `${bottom.name}档下限为 ${trimNum(bottom.minPct)}%（至少 ${bottom.minCount} 人），目前 ${bottom.count} 人、占比 ${formatPct(bottom.pct)}${
        bottom.shortPeople > 0 ? `，还差 ${bottom.shortPeople} 人` : "，已达到下限"
      }。`
    : ""
  const exemptText = dept.exempt ? "该部门人数少于豁免线，本次不纳入强制分布，下面的说明只供沟通参考。" : ""
  const paragraphOne = `${dept.name}本次参评 ${dept.headcount} 人。按当前${rulesFullLabel(rules)}，${topText}${bottomText}${exemptText}`

  const related = suggestions.filter((item) => item.department === dept.name)
  let paragraphTwo: string
  if (related.length === 0) {
    paragraphTwo = `${dept.name}当前校准后的档位与名额红线一致，没有需要因名额而调整的边缘人员。沟通时可以直接确认维持现档。`
  } else {
    const listed = related
      .slice(0, 6)
      .map((item) => `${names[item.employeeId] ?? item.employeeId}（${trimNum(item.score)} 分，${item.fromName}→${item.toName}）`)
      .join("、")
    const cliff = related.find((item) => (item.gap ?? 0) >= 8)
    const cliffText = cliff
      ? `分数断层较明显的是${names[cliff.employeeId] ?? ""}，得分为 ${trimNum(cliff.score)} 分，与分界得分 ${trimNum(cliff.boundaryScore ?? 0)} 分相差 ${trimNum(cliff.gap ?? 0)} 分。`
      : "建议调整的人员都紧邻档位分界。"
    paragraphTwo = `建议重点沟通 ${related.length} 人：${listed}。${cliffText}依据是部门内量化得分从高到低的排名，以及各档人数上限、下限，不是会上的感觉。`
  }

  const paragraphThree = `${rules.policyPrefix}请主管在校准会上逐一确认上述人员。若有人有未写入量化得分的关键贡献，请提供可以核对的事实后再单独讨论。`
  return [paragraphOne, paragraphTwo, paragraphThree].join("\n\n")
}

export function personRank(employees: Employee[], employee: Employee): { rank: number; total: number } {
  const peers = employees
    .filter((item) => item.department === employee.department)
    .sort((a, b) => b.kpiScore - a.kpiScore || a.id.localeCompare(b.id))
  const rank = peers.findIndex((item) => item.id === employee.id) + 1
  return { rank: rank > 0 ? rank : peers.length, total: peers.length }
}

export function buildPipScript(input: {
  employee: Employee
  dept: GroupSnapshot
  rules: Rules
  employees: Employee[]
  displayName: string
}): string {
  const { employee, dept, rules, employees, displayName } = input
  const { rank, total } = personRank(employees, employee)
  const initial = rules.grades.find((grade) => grade.id === employee.initialGradeId)?.name ?? employee.initialGradeId
  const calibrated = rules.grades.find((grade) => grade.id === employee.calibratedGradeId)
  const calibratedName = calibrated?.name ?? employee.calibratedGradeId
  const coefficientText =
    rules.coefficientEnabled && calibrated
      ? `，对应绩效系数 ${trimNum(calibrated.coefficient)}`
      : ""
  const affirm = `肯定贡献：${displayName}在${employee.position}岗位完成本周期工作，量化得分为 ${trimNum(employee.kpiScore)} 分。面谈先说已经完成的部分，再谈差距，避免一开口只宣布档位。`
  const facts = `客观事实对齐：该得分在${dept.name} ${total} 人中按从高到低排第 ${rank} 名。主管初评为${initial}档，当前校准为${calibratedName}档${coefficientText}。档位来自部门得分排序和强制分布名额。`
  const plan = `改进目标（PIP）：建议设置 ${rules.pipDays} 天改进期。期内至少约定一项可量化结果，以及两项主管可以检查的过程动作，书面确认，并在期末复核。`
  const trace = `合规留痕提醒：${rules.policyPrefix}面谈后请把提纲、员工确认和改进目标放在一起归档，并告知复核时间与内部申诉渠道。记录只写行为、结果和目标。`
  return [affirm, facts, plan, trace].join("\n\n")
}

export function pickTalkEmployee(employees: Employee[], rules: Rules, dept: string, preferredId?: string | null): Employee | null {
  const people = employees.filter((employee) => employee.department === dept)
  if (people.length === 0) return null
  if (preferredId) {
    const preferred = people.find((employee) => employee.id === preferredId)
    if (preferred) return preferred
  }
  const lowestId = rules.grades[rules.grades.length - 1]?.id
  const bottom = people.filter((employee) => employee.calibratedGradeId === lowestId)
  const pool = bottom.length > 0 ? bottom : people
  return [...pool].sort((a, b) => a.kpiScore - b.kpiScore || a.id.localeCompare(b.id))[0] ?? null
}
