import type { Employee, GradeDef } from "./types"

export type FieldKey =
  | "name"
  | "department"
  | "position"
  | "kpiScore"
  | "initialGrade"
  | "calibratedGrade"
  | "bonusBase"

export type FieldRequirement = "column" | "choice" | "optional"

export interface FieldSpec {
  key: FieldKey
  label: string
  requirement: FieldRequirement
  aliases: string[]
  hint: string
}

export const LEAVE_BLANK = "__blank__"

export const IMPORT_FIELDS: FieldSpec[] = [
  {
    key: "name",
    label: "员工姓名",
    requirement: "column",
    aliases: ["员工姓名", "姓名", "名字", "人员姓名", "员工名称"],
    hint: "必填。例如：姓名、员工姓名。",
  },
  {
    key: "department",
    label: "部门",
    requirement: "column",
    aliases: ["所属部门", "部门名称", "一级部门", "部门"],
    hint: "必填。强制分布按这一列分组。",
  },
  {
    key: "position",
    label: "岗位",
    requirement: "choice",
    aliases: ["岗位名称", "职位", "职务", "岗位"],
    hint: "需要明确选择对应列；如果表里没有，请选「岗位留空」，不要静默跳过。",
  },
  {
    key: "kpiScore",
    label: "量化KPI得分",
    requirement: "column",
    aliases: ["量化kpi得分", "kpi得分", "考核得分", "绩效得分", "考核分", "评分", "得分", "分数"],
    hint: "必填，且必须是数字。空单元格不会当成 0 分。",
  },
  {
    key: "initialGrade",
    label: "主管初评档位",
    requirement: "column",
    aliases: ["主管初评档位", "初评档位", "绩效等级", "考核等级", "初评", "等级", "档位"],
    hint: "必填。例如：初评、绩效等级。",
  },
  {
    key: "calibratedGrade",
    label: "校准后档位",
    requirement: "optional",
    aliases: ["校准后档位", "校准档位", "最终等级", "最终档位", "复核等级"],
    hint: "可选。不选则与主管初评相同。",
  },
  {
    key: "bonusBase",
    label: "奖金基数",
    requirement: "optional",
    aliases: ["奖金基数", "绩效基数", "基数"],
    hint: "可选。空着按 10000 估算。表里已填写的合法数字会原样保留，不会改成 10000。无法识别时整份表停止导入。",
  },
]

export type ColumnMapping = Record<FieldKey, string | null>

export function emptyMapping(): ColumnMapping {
  return {
    name: null,
    department: null,
    position: null,
    kpiScore: null,
    initialGrade: null,
    calibratedGrade: null,
    bonusBase: null,
  }
}

function norm(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_（）()【】[\]\-/\\·.。:：]/g, "")
}

function matchScore(header: string, field: FieldSpec): number {
  const normalized = norm(header)
  if (!normalized) return 0
  let best = 0
  for (const alias of field.aliases) {
    const needle = norm(alias)
    if (!needle) continue
    if (normalized === needle) best = Math.max(best, 100 + needle.length)
    else if (needle.length >= 2 && normalized.includes(needle)) best = Math.max(best, 70 + needle.length)
    else if (normalized.length >= 2 && needle.includes(normalized)) best = Math.max(best, 60 + normalized.length)
  }
  return best
}

export function autoMapColumns(headers: string[]): ColumnMapping {
  const mapping = emptyMapping()
  const candidates: { key: FieldKey; header: string; score: number }[] = []
  for (const field of IMPORT_FIELDS) {
    for (const header of headers) {
      const score = matchScore(header, field)
      if (score >= 60) candidates.push({ key: field.key, header, score })
    }
  }
  candidates.sort((a, b) => b.score - a.score || b.header.length - a.header.length)
  const usedHeaders = new Set<string>()
  const usedKeys = new Set<FieldKey>()
  for (const candidate of candidates) {
    if (usedHeaders.has(candidate.header) || usedKeys.has(candidate.key)) continue
    mapping[candidate.key] = candidate.header
    usedHeaders.add(candidate.header)
    usedKeys.add(candidate.key)
  }
  return mapping
}

export function mappingGaps(mapping: ColumnMapping): string[] {
  const gaps: string[] = []
  for (const field of IMPORT_FIELDS) {
    const value = mapping[field.key]
    if (field.requirement === "column" && !value) gaps.push(field.label)
    if (field.requirement === "choice" && value == null) gaps.push(`${field.label}（请选择列，或明确选择留空）`)
  }
  return gaps
}

export function canConfirmMapping(mapping: ColumnMapping): boolean {
  return mappingGaps(mapping).length === 0
}

export function cellText(raw: unknown): string {
  if (raw == null) return ""
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Number.isInteger(raw) ? String(raw) : String(raw)
  }
  return String(raw).trim()
}

export function parseScore(raw: unknown): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0 || raw > 1000) return null
    return Math.round(raw * 10) / 10
  }
  const text = cellText(raw).replace(/,/g, "").replace(/分$/, "").trim()
  if (!text || !/^\d+(\.\d+)?$/.test(text)) return null
  const value = Number(text)
  if (!Number.isFinite(value) || value < 0 || value > 1000) return null
  return Math.round(value * 10) / 10
}

/** 奖金基数单独解析，不套用得分的 1000 分上限。空值返回 blank，非法值返回 null。 */
export function parseBonusBase(raw: unknown): number | "blank" | null {
  if (raw == null) return "blank"
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0) return null
    return raw
  }
  const text = cellText(raw).replace(/,/g, "").replace(/元$/, "").trim()
  if (!text) return "blank"
  if (!/^\d+(\.\d+)?$/.test(text)) return null
  const value = Number(text)
  if (!Number.isFinite(value) || value < 0) return null
  return value
}

export function normalizeHeaders(row: unknown[]): string[] {
  const seen = new Map<string, number>()
  return row.map((cell, index) => {
    const base = cellText(cell) || `未命名列${index + 1}`
    const count = (seen.get(base) ?? 0) + 1
    seen.set(base, count)
    return count === 1 ? base : `${base}(${count})`
  })
}

export function unknownGradeValues(
  matrix: unknown[][],
  headers: string[],
  mapping: ColumnMapping,
  grades: GradeDef[],
): string[] {
  const known = new Set(grades.flatMap((grade) => [grade.id, grade.name]))
  const values = new Set<string>()
  for (const key of ["initialGrade", "calibratedGrade"] as const) {
    const header = mapping[key]
    if (!header || header === LEAVE_BLANK) continue
    const index = headers.indexOf(header)
    if (index < 0) continue
    for (const row of matrix.slice(1)) {
      if (isBlankRow(row)) continue
      const text = cellText(row[index])
      if (text && !known.has(text)) values.add(text)
    }
  }
  return [...values]
}

function isBlankRow(row: unknown[]): boolean {
  return row.every((cell) => cellText(cell) === "")
}

export function previewDataRows(matrix: unknown[][]): { rowNo: number; row: unknown[] }[] {
  const rows: { rowNo: number; row: unknown[] }[] = []
  matrix.slice(1).forEach((row, offset) => {
    if (isBlankRow(row)) return
    rows.push({ rowNo: offset + 2, row })
  })
  return rows
}

function columnIndex(headers: string[], mapping: ColumnMapping, key: FieldKey): number {
  const header = mapping[key]
  if (!header || header === LEAVE_BLANK) return -1
  return headers.indexOf(header)
}

export function buildEmployees(input: {
  matrix: unknown[][]
  headers: string[]
  mapping: ColumnMapping
  grades: GradeDef[]
  gradeMap: Record<string, string>
}): { employees: Employee[] } | { errors: string[] } {
  const gaps = mappingGaps(input.mapping)
  if (gaps.length > 0) {
    return { errors: [`还有列没有确认：${gaps.join("、")}。未确认前不会开始测算。`] }
  }
  const indexes = {
    name: columnIndex(input.headers, input.mapping, "name"),
    department: columnIndex(input.headers, input.mapping, "department"),
    position: columnIndex(input.headers, input.mapping, "position"),
    kpiScore: columnIndex(input.headers, input.mapping, "kpiScore"),
    initialGrade: columnIndex(input.headers, input.mapping, "initialGrade"),
    calibratedGrade: columnIndex(input.headers, input.mapping, "calibratedGrade"),
    bonusBase: columnIndex(input.headers, input.mapping, "bonusBase"),
  }
  const known = new Map<string, string>()
  for (const grade of input.grades) {
    known.set(grade.id, grade.id)
    known.set(grade.name, grade.id)
  }
  for (const [label, gradeId] of Object.entries(input.gradeMap)) {
    if (input.grades.some((grade) => grade.id === gradeId)) known.set(label, gradeId)
  }
  const errors: string[] = []
  const employees: Employee[] = []
  input.matrix.slice(1).forEach((row, offset) => {
    if (isBlankRow(row)) return
    const rowNo = offset + 2
    const name = indexes.name >= 0 ? cellText(row[indexes.name]) : ""
    const department = indexes.department >= 0 ? cellText(row[indexes.department]) : ""
    const position = indexes.position >= 0 ? cellText(row[indexes.position]) : ""
    const score = indexes.kpiScore >= 0 ? parseScore(row[indexes.kpiScore]) : null
    const initialRaw = indexes.initialGrade >= 0 ? cellText(row[indexes.initialGrade]) : ""
    const calibratedRaw = indexes.calibratedGrade >= 0 ? cellText(row[indexes.calibratedGrade]) : ""
    let bonusBase = 10000
    let bonusOk = true
    if (indexes.bonusBase >= 0) {
      const parsedBonus = parseBonusBase(row[indexes.bonusBase])
      if (parsedBonus === "blank") bonusBase = 10000
      else if (parsedBonus == null) {
        bonusOk = false
        errors.push(`第 ${rowNo} 行的奖金基数无法识别，已停止导入，不会改成默认 10000`)
      } else bonusBase = parsedBonus
    }
    if (!name) errors.push(`第 ${rowNo} 行缺少员工姓名`)
    if (!department) errors.push(`第 ${rowNo} 行缺少部门`)
    if (score == null) errors.push(`第 ${rowNo} 行的量化得分无法识别，已停止导入，不会按 0 分计算`)
    const initialGradeId = known.get(initialRaw)
    if (!initialGradeId) errors.push(`第 ${rowNo} 行的初评档位「${initialRaw || "空"}」还没有对照到等级`)
    let calibratedGradeId = initialGradeId
    if (calibratedRaw) {
      calibratedGradeId = known.get(calibratedRaw)
      if (!calibratedGradeId) errors.push(`第 ${rowNo} 行的校准档位「${calibratedRaw}」还没有对照到等级`)
    }
    if (!name || !department || score == null || !initialGradeId || !calibratedGradeId || !bonusOk) return
    employees.push({
      id: `import-${rowNo}-${employees.length + 1}`,
      name,
      department,
      position: position || "未填写",
      kpiScore: score,
      initialGradeId,
      calibratedGradeId,
      bonusBase,
    })
  })
  if (errors.length > 0) return { errors }
  if (employees.length === 0) return { errors: ["没有读到可测算的人员行"] }
  return { employees }
}
