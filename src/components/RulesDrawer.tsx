import { useEffect, useState } from "react"
import { UI } from "../content/copy"
import {
  PRESET_OPTIONS,
  cloneRules,
  discardUnappliedDraft,
  markCustomIfNeeded,
  newGradeId,
  targetSum,
  validateRules,
  withPreset,
} from "../lib/rules"
import type { GradeDef, PresetId, Rules } from "../lib/types"

function Numeric({
  label,
  value,
  onValue,
}: {
  label: string
  value: string
  onValue: (value: string, mode: "type" | "commit" | "cancel") => void
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block whitespace-nowrap text-[#5E584E]">{label}</span>
      <input
        className="field"
        inputMode="decimal"
        value={value}
        onChange={(event) => onValue(event.target.value, "type")}
        onBlur={() => onValue(value, "commit")}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault()
            event.stopPropagation()
            onValue("", "cancel")
          }
          if (event.key === "Enter") event.currentTarget.blur()
        }}
      />
    </label>
  )
}

export function RulesDrawer({
  open,
  suspended = false,
  rules,
  departments,
  headcount,
  modeLabel,
  onClose,
  onCommit,
  onDownloadTemplate,
  onExportRules,
  onImportRules,
  onRestore,
}: {
  open: boolean
  suspended?: boolean
  rules: Rules
  departments: string[]
  headcount: number
  modeLabel: string
  onClose: () => void
  onCommit: (rules: Rules) => void
  onDownloadTemplate: () => void
  onExportRules: () => void
  onImportRules: (file: File) => void
  onRestore: () => void
}) {
  const [draft, setDraft] = useState(() => cloneRules(rules))
  const [texts, setTexts] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<string[]>([])

  useEffect(() => {
    if (!open || suspended) return
    const previous = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener("keydown", onKey)
    }
  }, [open, onClose, suspended])

  useEffect(() => {
    setDraft(cloneRules(rules))
    setTexts({})
    setErrors([])
  }, [rules])

  useEffect(() => {
    if (!open) setTexts({})
  }, [open])

  if (!open) return null

  function abandonUnapplied() {
    setDraft(discardUnappliedDraft(rules))
    setTexts({})
    setErrors([])
  }

  function shown(key: string, numeric: number | undefined): string {
    if (key in texts) return texts[key]
    return numeric === undefined ? "" : String(numeric)
  }

  function applyDraft(next: Rules) {
    const checked = markCustomIfNeeded(next)
    const nextErrors = validateRules(checked)
    setDraft(checked)
    setErrors(nextErrors)
    if (nextErrors.length === 0) onCommit(checked)
  }

  function editText(
    key: string,
    raw: string,
    mode: "type" | "commit" | "cancel",
    apply: (current: Rules, value: number | null) => Rules,
    allowEmpty = false,
  ) {
    if (mode === "type") {
      setTexts((prev) => ({ ...prev, [key]: raw }))
      return
    }
    if (mode === "cancel" || !(key in texts)) {
      setTexts((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
      return
    }
    const trimmed = texts[key].trim()
    setTexts((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
    if (allowEmpty && trimmed === "") {
      applyDraft(apply(cloneRules(draft), null))
      return
    }
    if (!/^\d+(\.\d+)?$/.test(trimmed)) return
    applyDraft(apply(cloneRules(draft), Number(trimmed)))
  }

  function patch(mutator: (current: Rules) => Rules) {
    applyDraft(mutator(cloneRules(draft)))
  }

  const top = draft.grades[0]
  const bottom = draft.grades[draft.grades.length - 1]

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-navy/30" onMouseDown={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="规则配置"
        className="h-full w-full max-w-xl overflow-auto bg-[#FFFcf8] p-4 shadow-card sm:p-5"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-navy">规则配置</h2>
            <p className="mt-1 text-xs text-[#5E584E]">修改通过校验后自动保存在本机浏览器。</p>
          </div>
          <button type="button" className="btn-quiet" onClick={onClose}>
            关闭
          </button>
        </div>

        {errors.length > 0 && (
          <div className="mt-4 rounded-xl bg-[#FDECEC] p-3 text-sm text-seal">
            <p className="font-semibold">这组规则还不能生效，页面仍使用上一套有效规则。</p>
            <ul className="mt-1 list-disc pl-5">
              {errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
            <button type="button" className="btn-ghost mt-2" onClick={abandonUnapplied}>
              放弃未生效修改
            </button>
          </div>
        )}

        <section className="mt-4">
          <h3 className="font-bold text-navy">数据来源</h3>
          <p className="mt-1 text-sm leading-relaxed">
            当前是 {modeLabel}，共 {headcount} 人。导入任意表头的表格时，会先弹出「智能列映射」，确认后才测算。
          </p>
          <button type="button" className="btn-ghost mt-2" onClick={onDownloadTemplate}>
            {UI.downloadTemplate}
          </button>
        </section>

        <section className="mt-5">
          <h3 className="font-bold text-navy">绩效等级</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESET_OPTIONS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={draft.preset === preset.id ? "btn-primary" : "btn-ghost"}
                onClick={() => onCommit(withPreset(rules, preset.id))}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm">目标占比合计 {targetSum(draft.grades)}%</p>
          <div className="mt-3 space-y-3">
            {draft.grades.map((grade) => (
              <div key={grade.id} className="rounded-xl border border-line p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block text-sm">
                    <span className="mb-1 block whitespace-nowrap text-[#5E584E]">等级名称</span>
                    <input
                      className="field"
                      value={texts[`name-${grade.id}`] ?? grade.name}
                      onChange={(event) => setTexts((prev) => ({ ...prev, [`name-${grade.id}`]: event.target.value }))}
                      onBlur={() => {
                        const key = `name-${grade.id}`
                        if (!(key in texts)) return
                        const name = texts[key].trim()
                        setTexts((prev) => {
                          const next = { ...prev }
                          delete next[key]
                          return next
                        })
                        if (!name) return
                        patch((current) => ({
                          ...current,
                          grades: current.grades.map((item) => (item.id === grade.id ? { ...item, name } : item)),
                        }))
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          event.preventDefault()
                          event.stopPropagation()
                          setTexts((prev) => {
                            const next = { ...prev }
                            delete next[`name-${grade.id}`]
                            return next
                          })
                        }
                      }}
                    />
                  </label>
                  <Numeric
                    label="绩效系数"
                    value={shown(`coef-${grade.id}`, grade.coefficient)}
                    onValue={(raw, commit) =>
                      editText(`coef-${grade.id}`, raw, commit, (current, value) => ({
                        ...current,
                        grades: current.grades.map((item) =>
                          item.id === grade.id && value != null ? { ...item, coefficient: value } : item,
                        ),
                      }))
                    }
                  />
                  <Numeric
                    label="目标占比 %"
                    value={shown(`target-${grade.id}`, grade.target)}
                    onValue={(raw, commit) =>
                      editText(`target-${grade.id}`, raw, commit, (current, value) => ({
                        ...current,
                        grades: current.grades.map((item) => (item.id === grade.id && value != null ? { ...item, target: value } : item)),
                      }))
                    }
                  />
                  <Numeric
                    label="下限 %"
                    value={shown(`min-${grade.id}`, grade.min)}
                    onValue={(raw, commit) =>
                      editText(`min-${grade.id}`, raw, commit, (current, value) => ({
                        ...current,
                        grades: current.grades.map((item) => (item.id === grade.id && value != null ? { ...item, min: value } : item)),
                      }))
                    }
                  />
                  <Numeric
                    label="上限 %"
                    value={shown(`max-${grade.id}`, grade.max)}
                    onValue={(raw, commit) =>
                      editText(`max-${grade.id}`, raw, commit, (current, value) => ({
                        ...current,
                        grades: current.grades.map((item) => (item.id === grade.id && value != null ? { ...item, max: value } : item)),
                      }))
                    }
                  />
                </div>
                <button
                  type="button"
                  className="btn-quiet mt-2 px-0 text-seal"
                  disabled={draft.grades.length <= 2}
                  onClick={() =>
                    patch((current) => ({
                      ...current,
                      preset: "custom" as PresetId,
                      grades: current.grades.filter((item) => item.id !== grade.id),
                    }))
                  }
                >
                  删除此等级
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="btn-ghost mt-3"
            onClick={() => {
              const id = newGradeId(draft.grades)
              patch((current) => ({
                ...current,
                preset: "custom",
                grades: [...current.grades, { id, name: "新等级", target: 0, min: 0, max: 100, coefficient: 1 } satisfies GradeDef],
              }))
            }}
          >
            添加等级
          </button>
        </section>

        <section className="mt-5">
          <h3 className="font-bold text-navy">小部门豁免与部门配额</h3>
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={rules.smallDeptExempt}
              onChange={() => onCommit({ ...rules, smallDeptExempt: !rules.smallDeptExempt })}
            />
            <span className="whitespace-nowrap">人数少于指定值的小部门豁免强制分布</span>
          </label>
          <div className="mt-2 max-w-[160px]">
            <Numeric
              label="豁免人数（少于）"
              value={shown("threshold", draft.smallDeptThreshold)}
              onValue={(raw, commit) =>
                editText("threshold", raw, commit, (current, value) => ({
                  ...current,
                  smallDeptThreshold: value == null ? current.smallDeptThreshold : Math.round(value),
                }))
              }
            />
          </div>
          <div className="mt-3 space-y-3">
            {departments.map((dept) => (
              <div key={dept} className="rounded-xl border border-line p-3">
                <p className="whitespace-nowrap text-sm font-semibold">{dept}</p>
                {top && (
                  <Numeric
                    label={`${top.name}档上限 %（留空则跟随公司）`}
                    value={shown(`${dept}-${top.id}-max`, draft.deptOverrides[dept]?.[top.id]?.max)}
                    onValue={(raw, commit) =>
                      editText(
                        `${dept}-${top.id}-max`,
                        raw,
                        commit,
                        (current, value) => updateOverride(current, dept, top.id, "max", value),
                        true,
                      )
                    }
                  />
                )}
                {bottom && (
                  <div className="mt-2">
                    <Numeric
                      label={`${bottom.name}档下限 %（留空则跟随公司）`}
                      value={shown(`${dept}-${bottom.id}-min`, draft.deptOverrides[dept]?.[bottom.id]?.min)}
                      onValue={(raw, commit) =>
                        editText(
                          `${dept}-${bottom.id}-min`,
                          raw,
                          commit,
                          (current, value) => updateOverride(current, dept, bottom.id, "min", value),
                          true,
                        )
                      }
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="mt-5">
          <h3 className="font-bold text-navy">绩效系数</h3>
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={rules.coefficientEnabled}
              onChange={() => onCommit({ ...rules, coefficientEnabled: !rules.coefficientEnabled })}
            />
            <span>调档时显示系数和总包变化</span>
          </label>
        </section>

        <section className="mt-5">
          <h3 className="font-bold text-navy">话术模板</h3>
          <label className="mt-2 block text-sm">
            <span className="mb-1 block text-[#5E584E]">话术里的制度前缀</span>
            <textarea
              className="field min-h-20"
              value={texts.policy ?? draft.policyPrefix}
              onChange={(event) => setTexts((prev) => ({ ...prev, policy: event.target.value }))}
              onBlur={() => {
                if (!("policy" in texts)) return
                const policyPrefix = texts.policy.trim()
                setTexts((prev) => {
                  const next = { ...prev }
                  delete next.policy
                  return next
                })
                if (!policyPrefix) return
                patch((current) => ({ ...current, policyPrefix }))
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault()
                  event.stopPropagation()
                  setTexts((prev) => {
                    const next = { ...prev }
                    delete next.policy
                    return next
                  })
                }
              }}
            />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {([30, 60, 90] as const).map((days) => (
              <button
                key={days}
                type="button"
                className={rules.pipDays === days ? "btn-primary" : "btn-ghost"}
                onClick={() => onCommit({ ...rules, pipDays: days })}
              >
                {days} 天
              </button>
            ))}
          </div>
        </section>

        <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
          <button type="button" className="btn-ghost" onClick={onExportRules}>
            {UI.exportRules}
          </button>
          <label className="btn-ghost cursor-pointer">
            {UI.importRules}
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ""
                if (file) onImportRules(file)
              }}
            />
          </label>
          <button type="button" className="btn-ghost" onClick={onRestore}>
            {UI.restoreRules}
          </button>
        </div>
      </aside>
    </div>
  )
}

function updateOverride(rules: Rules, dept: string, gradeId: string, field: "min" | "max", value: number | null): Rules {
  const next = cloneRules(rules)
  const bucket = { ...(next.deptOverrides[dept] ?? {}) }
  const current = { ...(bucket[gradeId] ?? {}) }
  if (value == null) delete current[field]
  else current[field] = value
  if (current.min === undefined && current.max === undefined) delete bucket[gradeId]
  else bucket[gradeId] = current
  if (Object.keys(bucket).length === 0) delete next.deptOverrides[dept]
  else next.deptOverrides[dept] = bucket
  return next
}
