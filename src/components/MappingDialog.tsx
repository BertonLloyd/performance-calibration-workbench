import {
  IMPORT_FIELDS,
  LEAVE_BLANK,
  canConfirmMapping,
  cellText,
  mappingGaps,
  previewDataRows,
  type ColumnMapping,
  type FieldKey,
} from "../lib/mapping"
import type { GradeDef } from "../lib/types"
import { Modal } from "./Modal"

export function MappingDialog({
  fileName,
  headers,
  matrix,
  mapping,
  step,
  grades,
  unknownGrades,
  gradeMap,
  errors,
  onMapping,
  onGradeMap,
  onConfirmColumns,
  onConfirmGrades,
  onBack,
  onClose,
}: {
  fileName: string
  headers: string[]
  matrix: unknown[][]
  mapping: ColumnMapping
  step: "columns" | "grades"
  grades: GradeDef[]
  unknownGrades: string[]
  gradeMap: Record<string, string>
  errors: string[]
  onMapping: (key: FieldKey, value: string | null) => void
  onGradeMap: (label: string, gradeId: string) => void
  onConfirmColumns: () => void
  onConfirmGrades: () => void
  onBack: () => void
  onClose: () => void
}) {
  const gaps = mappingGaps(mapping)
  const preview = previewDataRows(matrix)
  return (
    <Modal title="智能列映射" onClose={onClose} wide>
      <p className="text-sm leading-relaxed text-[#5E584E]">
        正在读「{fileName}」。表头已自动猜测，请核对后再测算。未确认的必填列、空的得分，都不会进入计算，也不会当成 0 分。
      </p>
      {step === "columns" ? (
        <>
          <div className="mt-3 space-y-2">
            {IMPORT_FIELDS.map((field) => (
              <label key={field.key} className="grid items-center gap-2 sm:grid-cols-[140px_1fr]">
                <span className="whitespace-nowrap text-sm font-semibold">
                  {field.label}
                  {field.requirement !== "optional" ? "（必填）" : "（可选）"}
                </span>
                <select
                  className="field"
                  value={mapping[field.key] ?? ""}
                  onChange={(event) => {
                    const value = event.target.value
                    if (value === "") onMapping(field.key, null)
                    else if (value === LEAVE_BLANK) onMapping(field.key, LEAVE_BLANK)
                    else onMapping(field.key, value)
                  }}
                >
                  <option value="">{field.requirement === "optional" ? "不导入，使用默认" : "请选择对应列"}</option>
                  {field.requirement === "choice" && <option value={LEAVE_BLANK}>岗位留空</option>}
                  {headers.map((header) => (
                    <option key={header} value={header}>
                      {header}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <p className="mt-3 text-sm text-[#5E584E]">待导入 {preview.length} 行，下面全部列出。</p>
          <div className="mt-2 max-h-72 overflow-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-[#5E584E]">
                  <th className="whitespace-nowrap px-2 py-1">预览</th>
                  {IMPORT_FIELDS.filter((field) => field.requirement !== "optional" || mapping[field.key]).map((field) => (
                    <th key={field.key} className="whitespace-nowrap px-2 py-1">
                      {field.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.map(({ rowNo, row }) => (
                  <tr key={rowNo}>
                    <td className="whitespace-nowrap px-2 py-1">第 {rowNo} 行</td>
                    {IMPORT_FIELDS.filter((field) => field.requirement !== "optional" || mapping[field.key]).map((field) => {
                      const header = mapping[field.key]
                      const column = header && header !== LEAVE_BLANK ? headers.indexOf(header) : -1
                      const text = column >= 0 ? cellText(row[column]) : ""
                      const missingScore = field.key === "kpiScore" && !text
                      return (
                        <td key={field.key} className={`whitespace-nowrap px-2 py-1 ${missingScore ? "font-semibold text-seal" : ""}`}>
                          {header === LEAVE_BLANK ? "留空" : text || (missingScore ? "空，不会按 0 计算" : "空")}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {gaps.length > 0 && <p className="mt-3 text-sm font-semibold text-seal">请先指定：{gaps.join("、")}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="btn-primary" disabled={!canConfirmMapping(mapping)} onClick={onConfirmColumns}>
              确认列映射
            </button>
            <button type="button" className="btn-ghost" onClick={onClose}>
              取消导入
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-3 text-sm">这些档位叫法和当前等级不一致，请逐一对照。对照完成前不会测算。</p>
          <div className="mt-3 space-y-2">
            {unknownGrades.map((label) => (
              <label key={label} className="grid items-center gap-2 sm:grid-cols-[160px_1fr]">
                <span className="whitespace-nowrap text-sm font-semibold">{label}</span>
                <select className="field" value={gradeMap[label] ?? ""} onChange={(event) => onGradeMap(label, event.target.value)}>
                  <option value="">请选择等级</option>
                  {grades.map((grade) => (
                    <option key={grade.id} value={grade.id}>
                      {grade.name}档
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={onConfirmGrades}>
              确认导入并开始测算
            </button>
            <button type="button" className="btn-ghost" onClick={onBack}>
              返回修改列映射
            </button>
          </div>
        </>
      )}
      {errors.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-seal">
          {errors.slice(0, 8).map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
