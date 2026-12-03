import { demoEmployees } from "./demoData"
import { departmentOrder } from "./distribution"
import type { Employee, Model, Rules } from "./types"
import { defaultRules, remapEmployees, validateRules } from "./rules"
import { applySuggestionList, buildSuggestions } from "./suggest"

export interface TableFilter {
  dept: string
  change: "all" | "changed" | "unchanged"
}

export function bootModel(stored: Rules | null): Model {
  const rules = stored && validateRules(stored).length === 0 ? stored : defaultRules()
  return {
    rules,
    employees: remapEmployees(demoEmployees(), defaultRules().grades, rules.grades),
    mode: "builtin",
  }
}

export function loadBuiltin(model: Model): Model {
  return {
    ...model,
    mode: "builtin",
    employees: remapEmployees(demoEmployees(), defaultRules().grades, model.rules.grades),
  }
}

export function replaceRules(model: Model, rules: Rules): Model {
  if (validateRules(rules).length > 0) return model
  return {
    ...model,
    rules,
    employees: remapEmployees(model.employees, model.rules.grades, rules.grades),
  }
}

export function changeGrade(model: Model, employeeId: string, gradeId: string): Model {
  if (!model.rules.grades.some((grade) => grade.id === gradeId)) return model
  let changed = false
  const employees = model.employees.map((employee) => {
    if (employee.id !== employeeId || employee.calibratedGradeId === gradeId) return employee
    changed = true
    return { ...employee, calibratedGradeId: gradeId }
  })
  return changed ? { ...model, employees } : model
}

export function nudgeGrade(model: Model, employeeId: string, direction: -1 | 1): Model {
  const employee = model.employees.find((item) => item.id === employeeId)
  if (!employee) return model
  const index = model.rules.grades.findIndex((grade) => grade.id === employee.calibratedGradeId)
  if (index < 0) return model
  const next = model.rules.grades[index + direction]
  if (!next) return model
  return changeGrade(model, employeeId, next.id)
}

export function changeScore(model: Model, employeeId: string, score: number): Model {
  if (!Number.isFinite(score) || score < 0 || score > 1000) return model
  let changed = false
  const employees = model.employees.map((employee) => {
    if (employee.id !== employeeId || employee.kpiScore === score) return employee
    changed = true
    return { ...employee, kpiScore: score }
  })
  return changed ? { ...model, employees } : model
}

export function importPeople(model: Model, employees: Employee[]): Model {
  if (employees.length === 0) return model
  return { ...model, employees, mode: "imported" }
}

export function applyAllSuggestions(model: Model, names: Record<string, string>): Model {
  const suggestions = buildSuggestions(model.employees, model.rules, names)
  const employees = applySuggestionList(model.employees, suggestions)
  if (employees === model.employees) return model
  return { ...model, employees }
}

export function applyOneSuggestion(model: Model, employeeId: string, gradeId: string): Model {
  return changeGrade(model, employeeId, gradeId)
}

export function matchFilter(employee: Employee, filter: TableFilter): boolean {
  if (filter.dept !== "全部" && employee.department !== filter.dept) return false
  const changed = employee.initialGradeId !== employee.calibratedGradeId
  if (filter.change === "changed" && !changed) return false
  if (filter.change === "unchanged" && changed) return false
  return true
}

export function visibleEmployees(employees: Employee[], filter: TableFilter, editingId: string | null): Employee[] {
  return employees.filter((employee) => employee.id === editingId || matchFilter(employee, filter))
}

export function sortForTable(employees: Employee[]): Employee[] {
  const order = new Map(departmentOrder(employees).map((name, index) => [name, index]))
  return [...employees].sort((a, b) => {
    const dept = (order.get(a.department) ?? 99) - (order.get(b.department) ?? 99)
    if (dept !== 0) return dept
    return b.kpiScore - a.kpiScore || a.id.localeCompare(b.id)
  })
}
