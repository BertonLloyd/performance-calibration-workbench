import type { Employee, GradeDef, GradeOverride, PresetId, Rules } from "./types"

const PIP_DAYS = [30, 60, 90] as const

export const DEFAULT_POLICY_PREFIX = "根据本公司《绩效管理制度》中的强制分布规定，"

const PRESET_GRADES: Record<Exclude<PresetId, "custom">, GradeDef[]> = {
  "271": [
    { id: "A", name: "A", target: 20, min: 0, max: 20, coefficient: 1.2 },
    { id: "B", name: "B", target: 70, min: 50, max: 90, coefficient: 1 },
    { id: "C", name: "C", target: 10, min: 10, max: 30, coefficient: 0.6 },
  ],
  "1261": [
    { id: "S", name: "S", target: 10, min: 0, max: 10, coefficient: 1.4 },
    { id: "A", name: "A", target: 20, min: 0, max: 20, coefficient: 1.2 },
    { id: "B", name: "B", target: 60, min: 40, max: 80, coefficient: 1 },
    { id: "C", name: "C", target: 10, min: 10, max: 30, coefficient: 0.6 },
  ],
  five: [
    { id: "S", name: "S", target: 10, min: 0, max: 10, coefficient: 1.4 },
    { id: "A", name: "A", target: 20, min: 0, max: 20, coefficient: 1.2 },
    { id: "B+", name: "B+", target: 40, min: 20, max: 60, coefficient: 1 },
    { id: "B", name: "B", target: 20, min: 10, max: 40, coefficient: 0.9 },
    { id: "C", name: "C", target: 10, min: 10, max: 20, coefficient: 0.6 },
  ],
}

export const PRESET_OPTIONS: { id: Exclude<PresetId, "custom">; label: string }[] = [
  { id: "271", label: "2-7-1（A/B/C）" },
  { id: "1261", label: "1-2-6-1（S/A/B/C）" },
  { id: "five", label: "五级制（S/A/B+/B/C）" },
]

export function presetGrades(preset: Exclude<PresetId, "custom">): GradeDef[] {
  return PRESET_GRADES[preset].map((grade) => ({ ...grade }))
}

export function defaultRules(): Rules {
  return {
    preset: "271",
    grades: presetGrades("271"),
    smallDeptExempt: true,
    smallDeptThreshold: 5,
    deptOverrides: {},
    coefficientEnabled: true,
    policyPrefix: DEFAULT_POLICY_PREFIX,
    pipDays: 60,
  }
}

export function cloneRules(rules: Rules): Rules {
  return structuredClone(rules)
}

/** 放弃尚未生效的规则草稿，回到当前已经生效的规则，不清自定义项。 */
export function discardUnappliedDraft(active: Rules): Rules {
  return cloneRules(active)
}

export function targetSum(grades: GradeDef[]): number {
  const sum = grades.reduce((total, grade) => total + Number(grade.target || 0), 0)
  return Math.round(sum * 10) / 10
}

export function rulesShortLabel(rules: Rules): string {
  if (rules.preset === "271") return "271"
  if (rules.preset === "1261") return "1261"
  if (rules.preset === "five") return "五级制"
  return "自定义"
}

export function rulesFullLabel(rules: Rules): string {
  const preset = PRESET_OPTIONS.find((item) => item.id === rules.preset)
  if (preset) return preset.label
  const detail = rules.grades.map((grade) => `${grade.name}${trimTarget(grade.target)}%`).join(" / ")
  return `自定义（${detail}）`
}

function trimTarget(n: number): string {
  const rounded = Math.round(n * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export function withPreset(rules: Rules, preset: Exclude<PresetId, "custom">): Rules {
  const grades = presetGrades(preset)
  const ids = new Set(grades.map((grade) => grade.id))
  const deptOverrides: Rules["deptOverrides"] = {}
  for (const [dept, overrides] of Object.entries(rules.deptOverrides)) {
    const next: Record<string, GradeOverride> = {}
    for (const [gradeId, value] of Object.entries(overrides)) {
      if (ids.has(gradeId)) next[gradeId] = { ...value }
    }
    if (Object.keys(next).length > 0) deptOverrides[dept] = next
  }
  return {
    ...cloneRules(rules),
    preset,
    grades,
    deptOverrides,
  }
}

export function markCustomIfNeeded(rules: Rules): Rules {
  if (rules.preset === "custom") return rules
  const base = presetGrades(rules.preset)
  const same =
    base.length === rules.grades.length &&
    base.every((grade, index) => {
      const current = rules.grades[index]
      return (
        current.id === grade.id &&
        current.name === grade.name &&
        current.target === grade.target &&
        current.min === grade.min &&
        current.max === grade.max &&
        current.coefficient === grade.coefficient
      )
    })
  return same ? rules : { ...rules, preset: "custom" }
}

export function newGradeId(grades: GradeDef[]): string {
  const ids = new Set(grades.map((grade) => grade.id))
  let n = grades.length + 1
  let id = `g${n}`
  while (ids.has(id)) {
    n += 1
    id = `g${n}`
  }
  return id
}

export function validateRules(rules: Rules): string[] {
  const errors: string[] = []
  if (!Array.isArray(rules.grades) || rules.grades.length < 2) {
    errors.push("至少保留两个绩效等级")
    return errors
  }
  const names = new Set<string>()
  const ids = new Set<string>()
  for (const grade of rules.grades) {
    const name = grade.name.trim()
    if (!name) errors.push("等级名称不能为空")
    if (name.includes("→")) errors.push(`等级名称不要包含箭头：${name}`)
    if (names.has(name)) errors.push(`等级名称重复：${name}`)
    if (ids.has(grade.id)) errors.push(`等级编号重复：${grade.id}`)
    names.add(name)
    ids.add(grade.id)
    if (!Number.isFinite(grade.target) || !Number.isFinite(grade.min) || !Number.isFinite(grade.max)) {
      errors.push(`${name || "未命名等级"}的占比不是有效数字`)
      continue
    }
    if (grade.min < 0 || grade.max > 100 || grade.min > grade.max) {
      errors.push(`${name}的下限和上限需要落在 0% 到 100% 之间，且下限不能高于上限`)
    }
    if (grade.target < grade.min - 1e-6 || grade.target > grade.max + 1e-6) {
      errors.push(`${name}的目标占比需要落在下限和上限之间`)
    }
    if (!Number.isFinite(grade.coefficient) || grade.coefficient < 0 || grade.coefficient > 5) {
      errors.push(`${name}的绩效系数需要在 0 到 5 之间`)
    }
  }
  const sum = targetSum(rules.grades)
  if (Math.abs(sum - 100) > 0.05) {
    errors.push(`各档目标占比合计为 ${trimTarget(sum)}%，需要等于 100%`)
  }
  if (!Number.isInteger(rules.smallDeptThreshold) || rules.smallDeptThreshold < 1 || rules.smallDeptThreshold > 100) {
    errors.push("小部门豁免人数需要是 1 到 100 之间的整数")
  }
  if (!PIP_DAYS.includes(rules.pipDays)) {
    errors.push("改进期只能选择 30 天、60 天或 90 天")
  }
  if (!rules.policyPrefix.trim()) {
    errors.push("制度前缀不能为空")
  }
  for (const [dept, overrides] of Object.entries(rules.deptOverrides)) {
    for (const [gradeId, value] of Object.entries(overrides)) {
      const grade = rules.grades.find((item) => item.id === gradeId)
      if (!grade) {
        errors.push(`${dept}的配额指向了已删除的等级`)
        continue
      }
      const min = value.min ?? grade.min
      const max = value.max ?? grade.max
      if (min < 0 || max > 100 || min > max) {
        errors.push(`${dept}的${grade.name}档配额需要满足 0% ≤ 下限 ≤ 上限 ≤ 100%`)
      }
    }
  }
  return errors
}

export function remapGradeId(gradeId: string, from: GradeDef[], to: GradeDef[]): string {
  if (to.some((grade) => grade.id === gradeId)) return gradeId
  const index = from.findIndex((grade) => grade.id === gradeId)
  if (to.length === 0) return gradeId
  if (index < 0 || from.length <= 1) return to[Math.floor(to.length / 2)].id
  const mapped = Math.round((index * (to.length - 1)) / (from.length - 1))
  return to[Math.max(0, Math.min(to.length - 1, mapped))].id
}

export function remapEmployees(employees: Employee[], from: GradeDef[], to: GradeDef[]): Employee[] {
  return employees.map((employee) => ({
    ...employee,
    initialGradeId: remapGradeId(employee.initialGradeId, from, to),
    calibratedGradeId: remapGradeId(employee.calibratedGradeId, from, to),
  }))
}

interface PortableGrade {
  编号: string
  名称: string
  目标占比: number
  下限占比: number
  上限占比: number
  绩效系数: number
}

interface PortableRules {
  文件类型: string
  版本: number
  预设: PresetId
  小部门豁免: boolean
  小部门人数少于: number
  启用绩效系数: boolean
  制度前缀: string
  改进期天数: 30 | 60 | 90
  等级: PortableGrade[]
  部门配额: Record<string, Record<string, { 下限占比?: number; 上限占比?: number }>>
}

export function rulesToJson(rules: Rules): string {
  const portable: PortableRules = {
    文件类型: "绩效强制分布规则",
    版本: 1,
    预设: rules.preset,
    小部门豁免: rules.smallDeptExempt,
    小部门人数少于: rules.smallDeptThreshold,
    启用绩效系数: rules.coefficientEnabled,
    制度前缀: rules.policyPrefix,
    改进期天数: rules.pipDays,
    等级: rules.grades.map((grade) => ({
      编号: grade.id,
      名称: grade.name,
      目标占比: grade.target,
      下限占比: grade.min,
      上限占比: grade.max,
      绩效系数: grade.coefficient,
    })),
    部门配额: Object.fromEntries(
      Object.entries(rules.deptOverrides).map(([dept, overrides]) => [
        dept,
        Object.fromEntries(
          Object.entries(overrides).map(([gradeId, value]) => [
            gradeId,
            {
              ...(value.min !== undefined ? { 下限占比: value.min } : {}),
              ...(value.max !== undefined ? { 上限占比: value.max } : {}),
            },
          ]),
        ),
      ]),
    ),
  }
  return JSON.stringify(portable, null, 2)
}

export function rulesFromJson(text: string): { rules: Rules } | { error: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { error: "这个文件不是有效的 JSON，规则没有载入" }
  }
  if (!data || typeof data !== "object") return { error: "规则文件内容为空" }
  const record = data as Partial<PortableRules>
  if (record.文件类型 && record.文件类型 !== "绩效强制分布规则") {
    return { error: "这不是绩效强制分布规则文件" }
  }
  if (!Array.isArray(record.等级) || record.等级.length < 2) {
    return { error: "规则文件里缺少等级设置" }
  }
  const preset = record.预设
  const rules: Rules = {
    preset: preset === "271" || preset === "1261" || preset === "five" || preset === "custom" ? preset : "custom",
    grades: record.等级.map((grade, index) => ({
      id: String(grade?.编号 ?? `g${index + 1}`),
      name: String(grade?.名称 ?? "").trim(),
      target: Number(grade?.目标占比),
      min: Number(grade?.下限占比),
      max: Number(grade?.上限占比),
      coefficient: Number(grade?.绩效系数),
    })),
    smallDeptExempt: Boolean(record.小部门豁免),
    smallDeptThreshold: Number(record.小部门人数少于),
    coefficientEnabled: record.启用绩效系数 !== false,
    policyPrefix: String(record.制度前缀 ?? DEFAULT_POLICY_PREFIX),
    pipDays: record.改进期天数 === 30 || record.改进期天数 === 90 ? record.改进期天数 : 60,
    deptOverrides: {},
  }
  const overrides = record.部门配额 ?? {}
  for (const [dept, grades] of Object.entries(overrides)) {
    if (!grades || typeof grades !== "object") continue
    const next: Record<string, GradeOverride> = {}
    for (const [gradeId, value] of Object.entries(grades)) {
      if (!value || typeof value !== "object") continue
      const item: GradeOverride = {}
      if (value.下限占比 !== undefined && value.下限占比 !== null && value.下限占比 !== ("" as unknown)) {
        item.min = Number(value.下限占比)
      }
      if (value.上限占比 !== undefined && value.上限占比 !== null && value.上限占比 !== ("" as unknown)) {
        item.max = Number(value.上限占比)
      }
      if (item.min !== undefined || item.max !== undefined) next[gradeId] = item
    }
    if (Object.keys(next).length > 0) rules.deptOverrides[dept] = next
  }
  const errors = validateRules(rules)
  if (errors.length > 0) return { error: errors.join("；") }
  return { rules }
}
