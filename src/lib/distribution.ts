import { DEMO_DEPARTMENT_ORDER } from "./demoData"
import { clamp, formatPct, trimNum } from "./format"
import type { Employee, GradeDef, Rules } from "./types"

export interface GradeSlice {
  id: string
  name: string
  count: number
  pct: number
  minCount: number
  maxCount: number
  targetCount: number
  minPct: number
  maxPct: number
  targetPct: number
  overPeople: number
  shortPeople: number
  violated: boolean
  violationPp: number
  isHighest: boolean
  isLowest: boolean
}

export type Severity = "exempt" | "ok" | "warn" | "bad"

export interface GroupSnapshot {
  name: string
  headcount: number
  exempt: boolean
  severity: Severity
  grades: GradeSlice[]
  issues: string[]
  primaryIssue: string
}

export interface Snapshot {
  headcount: number
  departments: GroupSnapshot[]
  company: GroupSnapshot
  deviatingDeptCount: number
  severeDeptCount: number
  warnDeptCount: number
  topExcessPeople: number
  bottomShortPeople: number
  allPass: boolean
  passRate: number
  poolInitial: number
  poolCalibrated: number
}

export interface Quota {
  id: string
  name: string
  minCount: number
  maxCount: number
  targetCount: number
  minPct: number
  maxPct: number
  targetPct: number
}

const SEVERE_PP = 15

export function departmentOrder(employees: Employee[]): string[] {
  const present = new Set(employees.map((employee) => employee.department))
  const ordered = DEMO_DEPARTMENT_ORDER.filter((name) => present.has(name))
  for (const employee of employees) {
    if (!ordered.includes(employee.department)) ordered.push(employee.department)
  }
  return ordered
}

function floorEps(n: number): number {
  return Math.floor(n + 1e-8)
}

function ceilEps(n: number): number {
  return Math.ceil(n - 1e-8)
}

export function largestRemainder(headcount: number, weights: number[]): number[] {
  if (weights.length === 0) return []
  if (headcount <= 0) return weights.map(() => 0)
  const exact = weights.map((weight) => (headcount * weight) / 100)
  const floors = exact.map((value) => floorEps(value))
  let left = headcount - floors.reduce((sum, value) => sum + value, 0)
  const order = exact.map((value, index) => ({ index, frac: value - floorEps(value) }))
  order.sort((a, b) => {
    if (Math.abs(b.frac - a.frac) > 1e-8) return b.frac - a.frac
    return b.index - a.index
  })
  const counts = floors.slice()
  if (left > 0) {
    for (const item of order) {
      if (left <= 0) break
      counts[item.index] += 1
      left -= 1
    }
    if (left > 0) counts[counts.length - 1] += left
  } else if (left < 0) {
    for (const item of [...order].reverse()) {
      if (left >= 0) break
      if (counts[item.index] <= 0) continue
      counts[item.index] -= 1
      left += 1
    }
  }
  return counts
}

function safeBound(headcount: number, minPct: number, maxPct: number): { minCount: number; maxCount: number } {
  if (headcount <= 0) return { minCount: 0, maxCount: 0 }
  let minCount = clamp(ceilEps((headcount * minPct) / 100), 0, headcount)
  let maxCount = clamp(floorEps((headcount * maxPct) / 100), 0, headcount)
  if (minCount > maxCount) maxCount = minCount
  return { minCount, maxCount }
}

export function repairCounts(targets: number[], mins: number[], maxs: number[], headcount: number): number[] {
  const counts = targets.map((target, index) => {
    const lo = Math.min(mins[index] ?? 0, maxs[index] ?? headcount)
    const hi = Math.max(mins[index] ?? 0, maxs[index] ?? headcount)
    return clamp(target, lo, hi)
  })
  const sum = () => counts.reduce((total, value) => total + value, 0)
  let guard = headcount + counts.length + 8
  while (sum() > headcount && guard-- > 0) {
    let pick = -1
    let best = -Infinity
    for (let index = 0; index < counts.length; index += 1) {
      if (counts[index] <= mins[index]) continue
      const score = counts[index] - targets[index]
      if (score > best) {
        best = score
        pick = index
      }
    }
    if (pick < 0) break
    counts[pick] -= 1
  }
  guard = headcount + counts.length + 8
  while (sum() < headcount && guard-- > 0) {
    let pick = -1
    let best = -Infinity
    for (let index = 0; index < counts.length; index += 1) {
      if (counts[index] >= maxs[index]) continue
      const score = targets[index] - counts[index]
      if (score > best) {
        best = score
        pick = index
      }
    }
    if (pick < 0) break
    counts[pick] += 1
  }
  return counts
}

function boundsFor(grade: GradeDef, dept: string | null, rules: Rules): { min: number; max: number; target: number } {
  const override = dept ? rules.deptOverrides[dept]?.[grade.id] : undefined
  return {
    min: override?.min ?? grade.min,
    max: override?.max ?? grade.max,
    target: grade.target,
  }
}

export function quotasFor(headcount: number, rules: Rules, dept: string | null): Quota[] {
  const bounds = rules.grades.map((grade) => {
    const ratio = boundsFor(grade, dept, rules)
    const safe = safeBound(headcount, ratio.min, ratio.max)
    return { grade, ratio, ...safe }
  })
  const targets = repairCounts(
    largestRemainder(
      headcount,
      bounds.map((item) => item.ratio.target),
    ),
    bounds.map((item) => item.minCount),
    bounds.map((item) => item.maxCount),
    headcount,
  )
  return bounds.map((item, index) => ({
    id: item.grade.id,
    name: item.grade.name,
    minCount: item.minCount,
    maxCount: item.maxCount,
    targetCount: targets[index] ?? 0,
    minPct: item.ratio.min,
    maxPct: item.ratio.max,
    targetPct: item.ratio.target,
  }))
}

function issueText(slice: GradeSlice): string {
  if (slice.overPeople > 0) {
    return `${slice.name}档 ${formatPct(slice.pct)}，超出上限 ${trimNum(slice.violationPp)} 个百分点，多 ${slice.overPeople} 人`
  }
  if (slice.count === 0 && slice.shortPeople > 0) {
    return `${slice.name}档为 0%，低于下限 ${formatPct(slice.minPct)}`
  }
  if (slice.shortPeople > 0) {
    return `${slice.name}档 ${formatPct(slice.pct)}，低于下限 ${trimNum(slice.violationPp)} 个百分点，少 ${slice.shortPeople} 人`
  }
  return ""
}

export function evaluateGroup(name: string, people: Employee[], rules: Rules, allowExempt: boolean): GroupSnapshot {
  const headcount = people.length
  const exempt = allowExempt && rules.smallDeptExempt && headcount < rules.smallDeptThreshold
  const quotas = quotasFor(headcount, rules, exempt ? null : allowExempt ? name : null)
  const counts = new Map(rules.grades.map((grade) => [grade.id, 0]))
  let unknown = 0
  for (const person of people) {
    if (!counts.has(person.calibratedGradeId)) {
      unknown += 1
      continue
    }
    counts.set(person.calibratedGradeId, (counts.get(person.calibratedGradeId) ?? 0) + 1)
  }
  const grades: GradeSlice[] = quotas.map((quota, index) => {
    const count = counts.get(quota.id) ?? 0
    const pct = headcount === 0 ? 0 : (count / headcount) * 100
    let overPeople = 0
    let shortPeople = 0
    let violationPp = 0
    let violated = false
    if (count > quota.maxCount) {
      violated = true
      overPeople = count - quota.maxCount
      violationPp = pct - quota.maxPct
    } else if (count < quota.minCount) {
      violated = true
      shortPeople = quota.minCount - count
      violationPp = quota.minPct - pct
    }
    return {
      id: quota.id,
      name: quota.name,
      count,
      pct,
      minCount: quota.minCount,
      maxCount: quota.maxCount,
      targetCount: quota.targetCount,
      minPct: quota.minPct,
      maxPct: quota.maxPct,
      targetPct: quota.targetPct,
      overPeople,
      shortPeople,
      violated,
      violationPp: Math.max(0, violationPp),
      isHighest: index === 0,
      isLowest: index === quotas.length - 1,
    }
  })
  const issues = grades.map(issueText).filter(Boolean)
  if (unknown > 0) issues.push(`有 ${unknown} 人的档位无法识别，未计入各档人数`)
  let severity: Severity = "ok"
  if (!exempt) {
    for (const slice of grades) {
      if (!slice.violated) continue
      const severe = slice.violationPp >= SEVERE_PP - 1e-6 || (slice.isLowest && slice.count === 0 && slice.minCount >= 1)
      severity = severe ? "bad" : severity === "bad" ? "bad" : "warn"
    }
    if (unknown > 0 && severity === "ok") severity = "warn"
  } else {
    severity = "exempt"
  }
  const ranked = grades
    .filter((slice) => slice.violated)
    .sort((a, b) => {
      const aSevere = a.violationPp >= SEVERE_PP || (a.isLowest && a.count === 0 && a.minCount >= 1) ? 1 : 0
      const bSevere = b.violationPp >= SEVERE_PP || (b.isLowest && b.count === 0 && b.minCount >= 1) ? 1 : 0
      return bSevere - aSevere || b.violationPp - a.violationPp
    })
  const primaryIssue = exempt
    ? `人数少于 ${rules.smallDeptThreshold} 人，已豁免强制分布`
    : (ranked[0] ? issueText(ranked[0]) : "各档都在红线内")
  return { name, headcount, exempt, severity, grades, issues, primaryIssue }
}

function coefficientOf(rules: Rules, gradeId: string): number {
  return rules.grades.find((grade) => grade.id === gradeId)?.coefficient ?? 1
}

function poolOf(employees: Employee[], rules: Rules, key: "initialGradeId" | "calibratedGradeId"): number {
  return employees.reduce((sum, employee) => sum + employee.bonusBase * coefficientOf(rules, employee[key]), 0)
}

export function buildSnapshot(employees: Employee[], rules: Rules): Snapshot {
  const departments = departmentOrder(employees).map((name) =>
    evaluateGroup(
      name,
      employees.filter((employee) => employee.department === name),
      rules,
      true,
    ),
  )
  const company = evaluateGroup("全公司", employees, rules, false)
  const deviating = departments.filter((dept) => dept.severity === "bad" || dept.severity === "warn")
  const applicable = departments.filter((dept) => !dept.exempt && dept.headcount > 0)
  const okCount = applicable.filter((dept) => dept.severity === "ok").length
  const passRate =
    applicable.length === 0 ? (company.severity === "ok" ? 100 : 0) : Math.round((okCount / applicable.length) * 100)
  const top = company.grades[0]
  const bottom = company.grades[company.grades.length - 1]
  const allPass =
    company.severity === "ok" && departments.every((dept) => dept.exempt || dept.headcount === 0 || dept.severity === "ok")
  return {
    headcount: employees.length,
    departments,
    company,
    deviatingDeptCount: deviating.length,
    severeDeptCount: departments.filter((dept) => dept.severity === "bad").length,
    warnDeptCount: departments.filter((dept) => dept.severity === "warn").length,
    topExcessPeople: top?.overPeople ?? 0,
    bottomShortPeople: bottom?.shortPeople ?? 0,
    allPass,
    passRate,
    poolInitial: poolOf(employees, rules, "initialGradeId"),
    poolCalibrated: poolOf(employees, rules, "calibratedGradeId"),
  }
}

export function topExcessPhrase(snapshot: Snapshot): string {
  const grade = snapshot.company.grades[0]
  if (!grade) return "暂无等级"
  if (grade.overPeople > 0) return `${grade.name}档多出 ${grade.overPeople} 人`
  return `${grade.name}档未超出上限`
}

export function bottomShortPhrase(snapshot: Snapshot): string {
  const grade = snapshot.company.grades[snapshot.company.grades.length - 1]
  if (!grade) return "暂无等级"
  if (grade.shortPeople > 0) return `${grade.name}档还差 ${grade.shortPeople} 人`
  return `${grade.name}档已足额`
}

export function deviatePhrase(snapshot: Snapshot, shortLabel: string): string {
  if (snapshot.deviatingDeptCount <= 0) return "全部部门符合红线"
  return `发现 ${snapshot.deviatingDeptCount} 个部门偏离 ${shortLabel} 红线！`
}

export function severityLabel(severity: Severity): string {
  if (severity === "bad") return "严重超标"
  if (severity === "warn") return "预警"
  if (severity === "exempt") return "小部门豁免"
  return "达标"
}

export function gaugeStatus(snapshot: Snapshot): { rate: number; tone: "bad" | "warn" | "ok"; label: string } {
  if (snapshot.allPass) return { rate: 100, tone: "ok", label: "✅ 全公司校准达标" }
  if (snapshot.passRate === 100) return { rate: 100, tone: "warn", label: "部门已在红线内，全公司仍偏离" }
  if (snapshot.passRate === 0) return { rate: 0, tone: "bad", label: "尚未达标" }
  return { rate: snapshot.passRate, tone: "warn", label: "部分部门尚未达标" }
}

export function gradeName(rules: Rules, gradeId: string): string {
  return rules.grades.find((grade) => grade.id === gradeId)?.name ?? gradeId
}
