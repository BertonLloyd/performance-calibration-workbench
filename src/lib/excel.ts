import * as XLSX from "xlsx"
import { gradeName } from "./distribution"
import { IMPORT_FIELDS, cellText, normalizeHeaders } from "./mapping"
import type { Employee, Rules } from "./types"

export function matrixFromWorkbook(data: ArrayBuffer | string): unknown[][] {
  const book = typeof data === "string" ? XLSX.read(data, { type: "string" }) : XLSX.read(data, { type: "array" })
  const sheetName = book.SheetNames.find((name) => name.includes("评分")) ?? book.SheetNames[0]
  if (!sheetName) return []
  const sheet = book.Sheets[sheetName]
  const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, {
    header: 1,
    raw: true,
    defval: "",
    blankrows: false,
  })
  return rows.map((row) => (Array.isArray(row) ? row : []))
}

export function decodeCsvBuffer(buffer: ArrayBuffer): string {
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(buffer).replace(/^\uFEFF/, "")
  if (!utf8.includes("\uFFFD")) return utf8
  try {
    return new TextDecoder("gbk").decode(buffer)
  } catch {
    return utf8
  }
}

export function buildTemplateMatrix(): { data: unknown[][]; notes: unknown[][] } {
  const data = [
    ["员工姓名", "部门", "岗位", "量化KPI得分", "主管初评档位", "奖金基数"],
    ["示例甲", "销售部", "客户经理", 92, "A", 10000],
    ["示例乙", "研发部", "工程师", 61, "B", 10000],
  ]
  const notes: unknown[][] = [
    ["字段", "是否必填", "说明"],
    ...IMPORT_FIELDS.map((field) => [
      field.label,
      field.requirement === "optional" ? "可选" : "必填",
      field.hint,
    ]),
    ["填写位置", "必填", "请只在第一张「评分表」填写。第二张是说明，不会被导入。"],
    ["表头", "可不同", "表头名称可以和模板不一样。导入时会弹出列映射，确认后才开始测算。"],
    ["得分", "必填", "得分为空或不是数字时，整份表不会进入测算，也不会把空值当成 0 分。"],
  ]
  return { data, notes }
}

export function buildTemplateWorkbook(): XLSX.WorkBook {
  const { data, notes } = buildTemplateMatrix()
  const book = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet(data)
  sheet["!cols"] = [{ wch: 16 }, { wch: 14 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 12 }]
  const noteSheet = XLSX.utils.aoa_to_sheet(notes)
  noteSheet["!cols"] = [{ wch: 18 }, { wch: 12 }, { wch: 56 }]
  XLSX.utils.book_append_sheet(book, sheet, "评分表")
  XLSX.utils.book_append_sheet(book, noteSheet, "字段说明")
  return book
}

export function workbookToArray(book: XLSX.WorkBook): unknown[][] {
  const sheetName = book.SheetNames[0]
  const sheet = book.Sheets[sheetName]
  return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "" })
}

export function downloadWorkbook(book: XLSX.WorkBook, filename: string): void {
  XLSX.writeFile(book, filename)
}

export function changeMark(employee: Employee, rules: Rules): string {
  const from = gradeName(rules, employee.initialGradeId)
  const to = gradeName(rules, employee.calibratedGradeId)
  return from === to ? "未变动" : `${from}→${to}`
}

export function buildExportMatrix(employees: Employee[], rules: Rules): unknown[][] {
  const header = ["员工姓名", "部门", "岗位", "量化KPI得分", "主管初评档位", "校准后档位", "校准变动", "绩效系数", "奖金基数", "系数结果"]
  const rows = employees.map((employee) => {
    const coefficient = rules.grades.find((grade) => grade.id === employee.calibratedGradeId)?.coefficient ?? ""
    const amount = typeof coefficient === "number" ? Math.round(employee.bonusBase * coefficient * 100) / 100 : ""
    return [
      employee.name,
      employee.department,
      employee.position,
      employee.kpiScore,
      gradeName(rules, employee.initialGradeId),
      gradeName(rules, employee.calibratedGradeId),
      changeMark(employee, rules),
      rules.coefficientEnabled ? coefficient : "未启用",
      employee.bonusBase,
      rules.coefficientEnabled ? amount : "未启用",
    ]
  })
  return [header, ...rows]
}

export function downloadExport(employees: Employee[], rules: Rules): void {
  const book = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet(buildExportMatrix(employees, rules))
  sheet["!cols"] = [14, 12, 16, 14, 14, 14, 12, 12, 12, 12].map((wch) => ({ wch }))
  XLSX.utils.book_append_sheet(book, sheet, "校准结果")
  downloadWorkbook(book, "年终绩效校准结果.xlsx")
}

export function readUploadMatrix(buffer: ArrayBuffer, filename: string): unknown[][] {
  const lower = filename.toLowerCase()
  if (lower.endsWith(".csv")) return matrixFromWorkbook(decodeCsvBuffer(buffer))
  return matrixFromWorkbook(buffer)
}

export function headerRowOf(matrix: unknown[][]): string[] {
  return normalizeHeaders(matrix[0] ?? [])
}

export function previewCell(raw: unknown): string {
  const text = cellText(raw)
  return text || "空"
}
