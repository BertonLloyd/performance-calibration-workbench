import { useEffect, useMemo, useRef, useState } from "react"
import { BANNER_TEXT, UI } from "./content/copy"
import { DistCharts } from "./components/DistCharts"
import { Header } from "./components/Header"
import { KpiRow } from "./components/KpiRow"
import { ManualDialog } from "./components/ManualDialog"
import { MappingDialog } from "./components/MappingDialog"
import { RulesDrawer } from "./components/RulesDrawer"
import { ScriptDialog } from "./components/ScriptDialog"
import { Workbench } from "./components/Workbench"
import { buildSnapshot } from "./lib/distribution"
import { buildTemplateWorkbook, downloadExport, downloadWorkbook, headerRowOf, readUploadMatrix } from "./lib/excel"
import {
  autoMapColumns,
  buildEmployees,
  canConfirmMapping,
  parseScore,
  unknownGradeValues,
  type ColumnMapping,
  type FieldKey,
} from "./lib/mapping"
import {
  applyAllSuggestions,
  applyOneSuggestion,
  bootModel,
  changeGrade,
  changeScore,
  importPeople,
  loadBuiltin,
  nudgeGrade,
  replaceRules,
  sortForTable,
  visibleEmployees,
  type TableFilter,
} from "./lib/model"
import { namesFor } from "./lib/names"
import { defaultRules, rulesFromJson, rulesToJson } from "./lib/rules"
import { buildSuggestions } from "./lib/suggest"
import { bannerDismissed, dismissBannerStore, loadStoredRules, storeRules } from "./lib/storage"
import { trimNum } from "./lib/format"
import type { Employee, Rules } from "./lib/types"

interface ScoreDraft {
  id: string
  value: string
}

interface ImportDraft {
  fileName: string
  matrix: unknown[][]
  headers: string[]
  mapping: ColumnMapping
  gradeMap: Record<string, string>
  step: "columns" | "grades"
  errors: string[]
}

export function App() {
  const [model, setModel] = useState(() => bootModel(loadStoredRules()))
  const [showBanner, setShowBanner] = useState(() => !bannerDismissed())
  const [compact, setCompact] = useState(false)
  const [filter, setFilter] = useState<TableFilter>({ dept: "全部", change: "all" })
  const [scoreDraft, setScoreDraft] = useState<ScoreDraft | null>(null)
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [importDraft, setImportDraft] = useState<ImportDraft | null>(null)
  const [talk, setTalk] = useState<{ dept: string; employeeId: string | null } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const scoreRef = useRef<ScoreDraft | null>(null)
  const ignoreBlur = useRef(false)

  const names = useMemo(() => namesFor(model.employees, model.mode), [model.employees, model.mode])
  const snapshot = useMemo(() => buildSnapshot(model.employees, model.rules), [model.employees, model.rules])
  const suggestions = useMemo(
    () => buildSuggestions(model.employees, model.rules, names),
    [model.employees, model.rules, names],
  )
  const rows = useMemo(
    () => sortForTable(visibleEmployees(model.employees, filter, scoreDraft?.id ?? null)),
    [model.employees, filter, scoreDraft?.id],
  )

  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 16)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 2600)
    return () => window.clearTimeout(timer)
  }, [toast])

  function rememberScore(next: ScoreDraft | null) {
    scoreRef.current = next
    setScoreDraft(next)
  }

  function commitScore() {
    const current = scoreRef.current
    if (!current) return
    rememberScore(null)
    const parsed = parseScore(current.value)
    if (parsed == null) return
    setModel((prev) => changeScore(prev, current.id, parsed))
  }

  function beginScore(employee: Employee) {
    if (scoreRef.current && scoreRef.current.id !== employee.id) commitScore()
    rememberScore({ id: employee.id, value: trimNum(employee.kpiScore) })
  }

  function commitRules(rules: Rules) {
    setModel((prev) => {
      const next = replaceRules(prev, rules)
      if (next !== prev) storeRules(next.rules)
      return next
    })
  }

  async function onPickFile(file: File) {
    try {
      const matrix = readUploadMatrix(await file.arrayBuffer(), file.name)
      const headers = headerRowOf(matrix)
      if (headers.length === 0 || matrix.length < 2) {
        setToast("没有读到可映射的表头和人员行，尚未测算")
        return
      }
      setImportDraft({
        fileName: file.name,
        matrix,
        headers,
        mapping: autoMapColumns(headers),
        gradeMap: {},
        step: "columns",
        errors: [],
      })
    } catch {
      setToast("没有读出表格，请确认它是 Excel 或 CSV")
    }
  }

  function finishImport(draft: ImportDraft, gradeMap: Record<string, string>) {
    const result = buildEmployees({
      matrix: draft.matrix,
      headers: draft.headers,
      mapping: draft.mapping,
      grades: model.rules.grades,
      gradeMap,
    })
    if ("errors" in result) {
      setImportDraft({ ...draft, gradeMap, errors: result.errors, step: draft.step })
      return
    }
    rememberScore(null)
    setSuggestOpen(false)
    setModel((prev) => importPeople(prev, result.employees))
    setImportDraft(null)
    setToast(`已导入 ${result.employees.length} 人`)
  }

  function confirmColumns() {
    if (!importDraft || !canConfirmMapping(importDraft.mapping)) return
    const unknown = unknownGradeValues(importDraft.matrix, importDraft.headers, importDraft.mapping, model.rules.grades)
    if (unknown.length > 0) {
      const gradeMap = { ...importDraft.gradeMap }
      for (const label of unknown) if (!gradeMap[label]) gradeMap[label] = ""
      setImportDraft({ ...importDraft, step: "grades", gradeMap, errors: [] })
      return
    }
    finishImport(importDraft, importDraft.gradeMap)
  }

  function confirmGrades() {
    if (!importDraft) return
    const unknown = unknownGradeValues(importDraft.matrix, importDraft.headers, importDraft.mapping, model.rules.grades)
    const missing = unknown.filter((label) => !importDraft.gradeMap[label])
    if (missing.length > 0) {
      setImportDraft({ ...importDraft, errors: ["请先把未识别的档位全部对照到等级，再开始测算"] })
      return
    }
    finishImport(importDraft, importDraft.gradeMap)
  }

  const unknownNow = importDraft
    ? unknownGradeValues(importDraft.matrix, importDraft.headers, importDraft.mapping, model.rules.grades)
    : []

  return (
    <div className="min-h-screen">
      {showBanner && (
        <div className="bg-navy text-sm text-white">
          <div className="mx-auto flex max-w-[1200px] items-start gap-3 px-3 py-2 sm:px-5">
            <p className="min-w-0 flex-1 leading-relaxed">{BANNER_TEXT}</p>
            <button
              type="button"
              className="btn border border-white/40 bg-transparent text-white"
              onClick={() => {
                dismissBannerStore()
                setShowBanner(false)
              }}
            >
              {UI.closeGuide}
            </button>
          </div>
        </div>
      )}
      <Header
        compact={compact}
        onReloadBuiltin={() => {
          if (scoreRef.current) ignoreBlur.current = true
          rememberScore(null)
          setSuggestOpen(false)
          setModel((prev) => loadBuiltin(prev))
          setToast("已重新载入 40 人演示")
        }}
        onImport={() => fileRef.current?.click()}
        onExport={() => {
          downloadExport(model.employees, model.rules)
          setToast("已导出校准结果")
        }}
        onOpenRules={() => setRulesOpen(true)}
        onOpenManual={() => setManualOpen(true)}
      />
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls,.csv,text/csv"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) void onPickFile(file)
        }}
      />
      <main className="mx-auto min-w-0 max-w-[1200px] px-3 pb-10 sm:px-5">
        <KpiRow snapshot={snapshot} rules={model.rules} mode={model.mode} />
        <DistCharts snapshot={snapshot} onDept={(dept) => setTalk({ dept, employeeId: null })} />
        <Workbench
          rows={rows}
          snapshot={snapshot}
          rules={model.rules}
          names={names}
          filter={filter}
          suggestions={suggestions}
          suggestOpen={suggestOpen}
          editingId={scoreDraft?.id ?? null}
          editingValue={scoreDraft?.value ?? ""}
          totalCount={snapshot.headcount}
          onFilter={setFilter}
          onBeginScore={beginScore}
          onDraftScore={(value) => {
            const current = scoreRef.current
            if (!current) return
            rememberScore({ ...current, value })
          }}
          onCommitScore={() => {
            if (ignoreBlur.current) {
              ignoreBlur.current = false
              return
            }
            commitScore()
          }}
          onCancelScore={() => {
            ignoreBlur.current = true
            rememberScore(null)
          }}
          onNudge={(employeeId, direction) => setModel((prev) => nudgeGrade(prev, employeeId, direction))}
          onSetGrade={(employeeId, gradeId) => setModel((prev) => changeGrade(prev, employeeId, gradeId))}
          onToggleSuggest={() => setSuggestOpen(true)}
          onApplyAll={() => setModel((prev) => applyAllSuggestions(prev, names))}
          onApplyOne={(employeeId, gradeId) => setModel((prev) => applyOneSuggestion(prev, employeeId, gradeId))}
          onCloseSuggest={() => setSuggestOpen(false)}
          onTalkDept={(dept) => setTalk({ dept, employeeId: null })}
          onTalkPerson={(dept, employeeId) => setTalk({ dept, employeeId })}
        />
        <section aria-label="校准沟通与绩效面谈" className="card mt-3 p-3 sm:p-4">
          <h2 className="text-base font-bold text-navy">校准沟通与绩效面谈</h2>
          <p className="mt-1 text-sm leading-relaxed text-[#5E584E]">
            点部门或低绩效员工，生成给主管的三段沟通话术，以及「肯定贡献、客观事实对齐、改进目标、合规留痕」面谈提纲。
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {snapshot.departments.map((dept) => (
              <button key={dept.name} type="button" className="btn-ghost" onClick={() => setTalk({ dept: dept.name, employeeId: null })}>
                {dept.name}沟通
              </button>
            ))}
          </div>
        </section>
      </main>
      <footer className="mx-auto max-w-[1200px] px-3 pb-8 text-xs text-[#5E584E] sm:px-5">
        测算只在本机浏览器内完成。版权所有 © 2026 李维天。
      </footer>
      <RulesDrawer
        open={rulesOpen}
        suspended={manualOpen || importDraft != null || talk != null}
        rules={model.rules}
        departments={snapshot.departments.map((dept) => dept.name)}
        headcount={snapshot.headcount}
        modeLabel={model.mode === "builtin" ? "40 人演示" : "本公司导入数据"}
        onClose={() => setRulesOpen(false)}
        onCommit={commitRules}
        onDownloadTemplate={() => downloadWorkbook(buildTemplateWorkbook(), "年终绩效部门评分导入模板.xlsx")}
        onExportRules={() => downloadText(rulesToJson(model.rules), "本公司绩效分布规则.json")}
        onImportRules={(file) => {
          void file.text().then((text) => {
            const parsed = rulesFromJson(text)
            if ("error" in parsed) {
              setToast(parsed.error)
              return
            }
            commitRules(parsed.rules)
            setToast("已导入规则")
          })
        }}
        onRestore={() => {
          commitRules(defaultRules())
          setToast("已恢复默认规则")
        }}
      />
      {manualOpen && <ManualDialog onClose={() => setManualOpen(false)} />}
      {importDraft && (
        <MappingDialog
          fileName={importDraft.fileName}
          headers={importDraft.headers}
          matrix={importDraft.matrix}
          mapping={importDraft.mapping}
          step={importDraft.step}
          grades={model.rules.grades}
          unknownGrades={unknownNow}
          gradeMap={importDraft.gradeMap}
          errors={importDraft.errors}
          onMapping={(key: FieldKey, value) =>
            setImportDraft((prev) => (prev ? { ...prev, mapping: { ...prev.mapping, [key]: value }, errors: [] } : prev))
          }
          onGradeMap={(label, gradeId) =>
            setImportDraft((prev) => (prev ? { ...prev, gradeMap: { ...prev.gradeMap, [label]: gradeId } } : prev))
          }
          onConfirmColumns={confirmColumns}
          onConfirmGrades={confirmGrades}
          onBack={() => setImportDraft((prev) => (prev ? { ...prev, step: "columns", errors: [] } : prev))}
          onClose={() => setImportDraft(null)}
        />
      )}
      {talk && (
        <ScriptDialog
          key={`${talk.dept}-${talk.employeeId ?? "dept"}`}
          deptName={talk.dept}
          preferredId={talk.employeeId}
          snapshot={snapshot}
          employees={model.employees}
          rules={model.rules}
          names={names}
          suggestions={suggestions}
          onClose={() => setTalk(null)}
        />
      )}
      {toast && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-navy px-4 py-2 text-sm text-white">
          {toast}
        </div>
      )}
    </div>
  )
}

function downloadText(text: string, filename: string) {
  const blob = new Blob([text], { type: "application/json" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
