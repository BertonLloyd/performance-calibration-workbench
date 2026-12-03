import { useRef, useState } from "react"
import type { Snapshot } from "../lib/distribution"
import { severityLabel } from "../lib/distribution"
import { formatMoney, trimNum } from "../lib/format"
import { gradeName } from "../lib/distribution"
import type { TableFilter } from "../lib/model"
import type { Suggestion } from "../lib/suggest"
import type { Employee, Rules } from "../lib/types"
import { UI } from "../content/copy"

const SEVERITY_CLASS = {
  bad: "border-seal bg-[#FDECEC] text-seal",
  warn: "border-amberwarm bg-[#FFF4E6] text-amberwarm",
  ok: "border-jade bg-[#E7F6EF] text-jade",
  exempt: "border-line bg-[#F4F0E8] text-[#5E584E]",
} as const

export function Workbench({
  rows,
  snapshot,
  rules,
  names,
  filter,
  suggestions,
  suggestOpen,
  editingId,
  editingValue,
  totalCount,
  onFilter,
  onBeginScore,
  onDraftScore,
  onCommitScore,
  onCancelScore,
  onNudge,
  onSetGrade,
  onToggleSuggest,
  onApplyAll,
  onApplyOne,
  onCloseSuggest,
  onTalkDept,
  onTalkPerson,
}: {
  rows: Employee[]
  snapshot: Snapshot
  rules: Rules
  names: Record<string, string>
  filter: TableFilter
  suggestions: Suggestion[]
  suggestOpen: boolean
  editingId: string | null
  editingValue: string
  totalCount: number
  onFilter: (filter: TableFilter) => void
  onBeginScore: (employee: Employee) => void
  onDraftScore: (value: string) => void
  onCommitScore: () => void
  onCancelScore: () => void
  onNudge: (employeeId: string, direction: -1 | 1) => void
  onSetGrade: (employeeId: string, gradeId: string) => void
  onToggleSuggest: () => void
  onApplyAll: () => void
  onApplyOne: (employeeId: string, gradeId: string) => void
  onCloseSuggest: () => void
  onTalkDept: (dept: string) => void
  onTalkPerson: (dept: string, employeeId: string) => void
}) {
  const drag = useRef<{ id: string; pointerId: number; moved: boolean } | null>(null)
  const [ghost, setGhost] = useState<{ x: number; y: number; text: string } | null>(null)
  const suggestIds = new Set(suggestions.map((item) => item.employeeId))
  const lowestId = rules.grades[rules.grades.length - 1]?.id
  const delta = snapshot.poolCalibrated - snapshot.poolInitial
  const deltaText =
    Math.abs(delta) < 0.001 ? "与初评一致" : delta < 0 ? `较初评少 ${formatMoney(Math.abs(delta))}` : `较初评多 ${formatMoney(delta)}`

  return (
    <section aria-label="绩效校准工作台" className="card mt-3 min-w-0 p-3 sm:p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-navy">绩效校准工作台</h2>
          <p className="mt-1 text-xs text-[#5E584E]">上方卡片和图表按全部 {totalCount} 人计算，筛选只影响下面的名单。</p>
        </div>
        <button type="button" className="btn-primary" onClick={onToggleSuggest}>
          {UI.suggest}
        </button>
      </div>

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {snapshot.departments.map((dept) => (
          <button
            key={dept.name}
            type="button"
            className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-semibold ${SEVERITY_CLASS[dept.severity]}`}
            onClick={() => onTalkDept(dept.name)}
          >
            {dept.name} · {severityLabel(dept.severity)}
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <label className="text-sm">
          <span className="mr-2 whitespace-nowrap text-[#5E584E]">部门</span>
          <select className="field w-auto" value={filter.dept} onChange={(event) => onFilter({ ...filter, dept: event.target.value })}>
            <option value="全部">全部部门</option>
            {snapshot.departments.map((dept) => (
              <option key={dept.name} value={dept.name}>
                {dept.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mr-2 whitespace-nowrap text-[#5E584E]">变动</span>
          <select
            className="field w-auto"
            value={filter.change}
            onChange={(event) => onFilter({ ...filter, change: event.target.value as TableFilter["change"] })}
          >
            <option value="all">全部人员</option>
            <option value="changed">仅看有变动</option>
            <option value="unchanged">仅看未变动</option>
          </select>
        </label>
        <p className="self-center whitespace-nowrap text-sm text-[#5E584E]">当前名单 {rows.length} 人</p>
      </div>

      {rules.coefficientEnabled && (
        <p className="mt-3 text-sm text-navy">
          校准后系数总包 {formatMoney(snapshot.poolCalibrated)}，{deltaText}
        </p>
      )}

      <div className="mt-3 rounded-xl border border-dashed border-line bg-[#FFFcf8] p-3">
        <p className="text-sm text-[#5E584E]">按住「拖动」放到目标档</p>
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {rules.grades.map((grade) => (
            <div
              key={grade.id}
              data-grade-id={grade.id}
              className="shrink-0 whitespace-nowrap rounded-full border border-navy px-3 py-2 text-sm font-semibold text-navy"
            >
              {grade.name}档
            </div>
          ))}
        </div>
      </div>

      {suggestOpen && (
        <div className="mt-3 rounded-xl border border-[#F0C9C4] bg-[#FFF7F6] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-navy">建议调档名单</h3>
            <div className="flex gap-2">
              <button type="button" className="btn-primary" onClick={onApplyAll} disabled={suggestions.length === 0}>
                采纳全部建议
              </button>
              <button type="button" className="btn-ghost" onClick={onCloseSuggest}>
                收起建议
              </button>
            </div>
          </div>
          {suggestions.length === 0 ? (
            <p className="mt-2 text-sm">当前没有待采纳的调整建议。</p>
          ) : (
            <ol className="mt-2 space-y-2">
              {suggestions.map((item) => (
                <li key={item.employeeId} className="rounded-lg bg-white p-2 text-sm leading-relaxed">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="whitespace-nowrap font-semibold">
                      {item.department} · {names[item.employeeId]} · {item.fromName}→{item.toName}
                    </span>
                    <button type="button" className="btn-ghost" onClick={() => onApplyOne(item.employeeId, item.toId)}>
                      采纳这条
                    </button>
                  </div>
                  <p className="mt-1 text-[#3C3832]">{item.reason}</p>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[920px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-left text-[#5E584E]">
              {["姓名", "部门", "岗位", "量化得分", "初评档位", "校准后档位", "变动", rules.coefficientEnabled ? "绩效系数" : "", "面谈"]
                .filter(Boolean)
                .map((title, index) => (
                  <th
                    key={title}
                    className={`whitespace-nowrap bg-[#F4F0E8] px-2 py-2 font-semibold ${index === 0 ? "sticky left-0 z-10" : ""}`}
                  >
                    {title}
                  </th>
                ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((employee) => {
              const index = rules.grades.findIndex((grade) => grade.id === employee.calibratedGradeId)
              const changed = employee.initialGradeId !== employee.calibratedGradeId
              const marked = suggestIds.has(employee.id)
              const from = gradeName(rules, employee.initialGradeId)
              const to = gradeName(rules, employee.calibratedGradeId)
              const coefficient = rules.grades.find((grade) => grade.id === employee.calibratedGradeId)
              return (
                <tr key={employee.id} className={marked ? "bg-[#FDECEC]" : changed ? "bg-[#FFF6EA]" : "bg-white"}>
                  <td className="sticky left-0 z-10 whitespace-nowrap bg-inherit px-2 py-2 font-semibold">{names[employee.id]}</td>
                  <td className="whitespace-nowrap px-2 py-2">
                    <button type="button" className="whitespace-nowrap font-semibold text-navy underline-offset-2 hover:underline" onClick={() => onTalkDept(employee.department)}>
                      {employee.department}
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2">{employee.position}</td>
                  <td className="whitespace-nowrap px-2 py-2">
                    {editingId === employee.id ? (
                      <input
                        autoFocus
                        aria-label={`${names[employee.id]}的量化得分`}
                        className="field w-20 py-1"
                        inputMode="decimal"
                        value={editingValue}
                        onChange={(event) => onDraftScore(event.target.value)}
                        onBlur={onCommitScore}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") {
                            event.preventDefault()
                            event.stopPropagation()
                            onCancelScore()
                          }
                          if (event.key === "Enter") {
                            event.preventDefault()
                            event.currentTarget.blur()
                          }
                        }}
                      />
                    ) : (
                      <button type="button" className="tabular-nums underline-offset-2 hover:underline" onClick={() => onBeginScore(employee)}>
                        {trimNum(employee.kpiScore)}
                      </button>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2">{from}档</td>
                  <td className="whitespace-nowrap px-2 py-2">
                    <div className="flex items-center gap-1">
                      <button type="button" className="btn-ghost px-2 py-1" disabled={index <= 0} onClick={() => onNudge(employee.id, -1)}>
                        升档
                      </button>
                      <span className="whitespace-nowrap font-semibold">{to}档</span>
                      <button
                        type="button"
                        className="btn-ghost px-2 py-1"
                        disabled={index < 0 || index >= rules.grades.length - 1}
                        onClick={() => onNudge(employee.id, 1)}
                      >
                        降档
                      </button>
                      <button
                        type="button"
                        className="btn-quiet px-2 py-1"
                        aria-label={`${names[employee.id]}拖拽调整档位`}
                        onPointerDown={(event) => {
                          if (event.button !== 0) return
                          drag.current = { id: employee.id, pointerId: event.pointerId, moved: false }
                          event.currentTarget.setPointerCapture(event.pointerId)
                        }}
                        onPointerMove={(event) => {
                          const current = drag.current
                          if (!current || current.pointerId !== event.pointerId) return
                          current.moved = true
                          setGhost({ x: event.clientX, y: event.clientY, text: names[employee.id] })
                        }}
                        onPointerUp={(event) => {
                          const current = drag.current
                          drag.current = null
                          setGhost(null)
                          if (!current || current.pointerId !== event.pointerId || !current.moved) return
                          const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-grade-id]")
                          const gradeId = target instanceof HTMLElement ? target.dataset.gradeId : undefined
                          if (gradeId) onSetGrade(current.id, gradeId)
                        }}
                      >
                        拖动
                      </button>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 font-semibold">{changed ? `${from}→${to}` : "未变动"}</td>
                  {rules.coefficientEnabled && (
                    <td className="whitespace-nowrap px-2 py-2 tabular-nums">
                      {coefficient ? `${trimNum(coefficient.coefficient)} · ${formatMoney(employee.bonusBase * coefficient.coefficient)}` : "—"}
                    </td>
                  )}
                  <td className="whitespace-nowrap px-2 py-2">
                    {(employee.calibratedGradeId === lowestId || suggestIds.has(employee.id)) && (
                      <button type="button" className="btn-quiet px-2 py-1" onClick={() => onTalkPerson(employee.department, employee.id)}>
                        面谈提纲
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {ghost && (
        <div className="pointer-events-none fixed z-40 rounded-full bg-navy px-3 py-1 text-sm text-white" style={{ left: ghost.x + 12, top: ghost.y + 12 }}>
          {ghost.text}
        </div>
      )}
    </section>
  )
}
