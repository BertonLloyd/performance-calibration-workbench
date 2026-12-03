import { departmentOrder, quotasFor } from "./distribution"
import { trimNum } from "./format"
import type { Employee, Rules } from "./types"

export interface Suggestion {
  employeeId: string
  department: string
  fromId: string
  toId: string
  fromName: string
  toName: string
  score: number
  rank: number
  headcount: number
  boundaryScore: number | null
  gap: number | null
  reason: string
}

function byScore(a: Employee, b: Employee): number {
  return b.kpiScore - a.kpiScore || a.id.localeCompare(b.id)
}

export function idealGradeIds(people: Employee[], rules: Rules, dept: string | null): Map<string, string> {
  const quotas = quotasFor(people.length, rules, dept)
  const sorted = [...people].sort(byScore)
  const result = new Map<string, string>()
  let cursor = 0
  for (const quota of quotas) {
    for (let index = 0; index < quota.targetCount; index += 1) {
      const person = sorted[cursor]
      if (!person) break
      result.set(person.id, quota.id)
      cursor += 1
    }
  }
  const fallback = quotas[Math.floor(quotas.length / 2)] ?? quotas[0]
  for (; cursor < sorted.length; cursor += 1) {
    if (fallback) result.set(sorted[cursor].id, fallback.id)
  }
  return result
}

function composeReason(input: {
  display: string
  dept: string
  score: number
  rank: number
  headcount: number
  boundary: number | null
  gap: number | null
  movingDown: boolean
  fromName: string
  toName: string
  fromCount: number
  toCount: number
  fromMax: number | null
  toMin: number | null
}): string {
  const bits = [
    `${input.display}的量化得分为 ${trimNum(input.score)} 分，在${input.dept} ${input.headcount} 人中按得分从高到低排第 ${input.rank} 名`,
  ]
  if (input.boundary != null && input.gap != null) {
    const side = input.movingDown ? "更高档" : "更低档"
    bits.push(`与仍应留在${side}的分界得分 ${trimNum(input.boundary)} 分相差 ${trimNum(input.gap)} 分`)
    if (input.gap >= 8) bits.push("分界两侧有明显分数断层")
  }
  if (input.fromMax != null && input.fromCount > input.fromMax) {
    bits.push(`当前${input.fromName}档 ${input.fromCount} 人，超出上限 ${input.fromMax} 人`)
  } else if (input.toMin != null && input.toCount < input.toMin) {
    bits.push(`当前${input.toName}档 ${input.toCount} 人，低于下限 ${input.toMin} 人`)
  } else if (input.fromMax != null) {
    bits.push(`${input.fromName}档上限 ${input.fromMax} 人，当前 ${input.fromCount} 人`)
  }
  bits.push(`建议由${input.fromName}档调整为${input.toName}档`)
  return `${bits.join("，")}。`
}

export function buildSuggestions(employees: Employee[], rules: Rules, names: Record<string, string>): Suggestion[] {
  const suggestions: Suggestion[] = []
  for (const dept of departmentOrder(employees)) {
    const people = employees.filter((employee) => employee.department === dept)
    const exempt = rules.smallDeptExempt && people.length < rules.smallDeptThreshold
    if (exempt || people.length === 0) continue
    const ideal = idealGradeIds(people, rules, dept)
    const quotas = quotasFor(people.length, rules, dept)
    const indexOf = new Map(rules.grades.map((grade, index) => [grade.id, index]))
    const nameOf = new Map(rules.grades.map((grade) => [grade.id, grade.name]))
    const sorted = [...people].sort(byScore)
    const rankOf = new Map(sorted.map((person, index) => [person.id, index + 1]))
    const actual = new Map(rules.grades.map((grade) => [grade.id, 0]))
    for (const person of people) {
      if (actual.has(person.calibratedGradeId)) {
        actual.set(person.calibratedGradeId, (actual.get(person.calibratedGradeId) ?? 0) + 1)
      }
    }
    for (const person of sorted) {
      const toId = ideal.get(person.id)
      if (!toId || toId === person.calibratedGradeId) continue
      const fromId = person.calibratedGradeId
      const fromIndex = indexOf.get(fromId) ?? 0
      const toIndex = indexOf.get(toId) ?? 0
      const movingDown = toIndex > fromIndex
      const boundaryPool = sorted.filter((candidate) => {
        const idealId = ideal.get(candidate.id)
        const idealIndex = idealId ? indexOf.get(idealId) : undefined
        if (idealIndex === undefined) return false
        return movingDown ? idealIndex < toIndex : idealIndex > toIndex
      })
      let boundary: number | null = null
      if (boundaryPool.length > 0) {
        const scores = boundaryPool.map((candidate) => candidate.kpiScore)
        boundary = movingDown ? Math.min(...scores) : Math.max(...scores)
      }
      const gap = boundary == null ? null : Math.abs(Math.round((boundary - person.kpiScore) * 10) / 10)
      const fromName = nameOf.get(fromId) ?? fromId
      const toName = nameOf.get(toId) ?? toId
      const fromQuota = quotas.find((quota) => quota.id === fromId)
      const toQuota = quotas.find((quota) => quota.id === toId)
      suggestions.push({
        employeeId: person.id,
        department: dept,
        fromId,
        toId,
        fromName,
        toName,
        score: person.kpiScore,
        rank: rankOf.get(person.id) ?? 0,
        headcount: people.length,
        boundaryScore: boundary,
        gap,
        reason: composeReason({
          display: names[person.id] ?? person.name,
          dept,
          score: person.kpiScore,
          rank: rankOf.get(person.id) ?? 0,
          headcount: people.length,
          boundary,
          gap,
          movingDown,
          fromName,
          toName,
          fromCount: actual.get(fromId) ?? 0,
          toCount: actual.get(toId) ?? 0,
          fromMax: fromQuota?.maxCount ?? null,
          toMin: toQuota?.minCount ?? null,
        }),
      })
    }
  }
  return suggestions
}

export function applySuggestionList(employees: Employee[], suggestions: Suggestion[]): Employee[] {
  if (suggestions.length === 0) return employees
  const nextGrade = new Map(suggestions.map((item) => [item.employeeId, item.toId]))
  let changed = false
  const next = employees.map((employee) => {
    const gradeId = nextGrade.get(employee.id)
    if (!gradeId || gradeId === employee.calibratedGradeId) return employee
    changed = true
    return { ...employee, calibratedGradeId: gradeId }
  })
  return changed ? next : employees
}
