import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { BANNER_TEXT, MANUAL_TABS, UI } from "../content/copy"
import { demoEmployees } from "./demoData"
import {
  bottomShortPhrase,
  buildSnapshot,
  deviatePhrase,
  gaugeStatus,
  quotasFor,
  topExcessPhrase,
} from "./distribution"
import { buildExportMatrix, buildTemplateWorkbook, headerRowOf, matrixFromWorkbook, workbookToArray } from "./excel"
import { formatMoney } from "./format"
import {
  autoMapColumns,
  buildEmployees,
  canConfirmMapping,
  mappingGaps,
  parseBonusBase,
  parseScore,
  previewDataRows,
  unknownGradeValues,
  LEAVE_BLANK,
} from "./mapping"
import { applyAllSuggestions, bootModel, changeGrade, loadBuiltin, replaceRules, visibleEmployees } from "./model"
import { maskNames, namesFor } from "./names"
import { cloneRules, defaultRules, discardUnappliedDraft, markCustomIfNeeded, rulesFromJson, rulesToJson, targetSum, validateRules, withPreset } from "./rules"
import { buildSuggestions } from "./suggest"
import * as XLSX from "xlsx"

const demo = () => bootModel(null)

describe("默认 2-7-1 与双重校验", () => {
  it("默认规则合计为 100%，并同时给出部门与全公司名额", () => {
    const rules = defaultRules()
    expect(rules.preset).toBe("271")
    expect(targetSum(rules.grades)).toBe(100)
    expect(validateRules(rules)).toEqual([])
    const company = quotasFor(40, rules, null)
    expect(company.map((item) => item.targetCount)).toEqual([8, 28, 4])
    expect(company[0]).toMatchObject({ name: "A", maxCount: 8, minCount: 0 })
    expect(company[2]).toMatchObject({ name: "C", minCount: 4, maxCount: 12 })
    const sales = quotasFor(20, rules, "销售部")
    expect(sales[0].maxCount).toBe(4)
    expect(sales[2].minCount).toBe(2)
    const research = quotasFor(5, rules, "研发部")
    expect(research.map((item) => item.targetCount)).toEqual([1, 3, 1])
  })

  it("40 人演示里销售 A 档 45%、研发 C 档 0%、运营 A 档 30%，并按红线判定", () => {
    const model = demo()
    expect(model.employees).toHaveLength(40)
    const snapshot = buildSnapshot(model.employees, model.rules)
    const byName = Object.fromEntries(snapshot.departments.map((dept) => [dept.name, dept]))
    const salesA = byName["销售部"].grades[0]
    const researchC = byName["研发部"].grades[2]
    const opsA = byName["运营部"].grades[0]
    expect(salesA.count).toBe(9)
    expect(salesA.pct).toBeCloseTo(45, 5)
    expect(salesA.overPeople).toBe(5)
    expect(byName["销售部"].severity).toBe("bad")
    expect(researchC.count).toBe(0)
    expect(researchC.pct).toBe(0)
    expect(byName["研发部"].severity).toBe("bad")
    expect(opsA.count).toBe(3)
    expect(opsA.pct).toBeCloseTo(30, 5)
    expect(byName["运营部"].severity).toBe("warn")
    expect(byName["职能部"].severity).toBe("exempt")
    expect(byName["客服部"].severity).toBe("exempt")
    expect(snapshot.headcount).toBe(40)
    expect(snapshot.deviatingDeptCount).toBe(3)
    expect(snapshot.topExcessPeople).toBe(5)
    expect(snapshot.bottomShortPeople).toBe(2)
    expect(snapshot.company.grades[0].count).toBe(13)
    expect(snapshot.company.grades[2].count).toBe(2)
    expect(deviatePhrase(snapshot, "271")).toBe("发现 3 个部门偏离 271 红线！")
    expect(topExcessPhrase(snapshot)).toBe("A档多出 5 人")
    expect(bottomShortPhrase(snapshot)).toBe("C档还差 2 人")
    expect(gaugeStatus(snapshot).tone).toBe("bad")
    expect(snapshot.allPass).toBe(false)
  })
})

describe("调档后占比与指标一致", () => {
  it("下调一名销售 A 档后，部门占比和全公司超标人数一起变化", () => {
    const model = demo()
    const person = model.employees.find((employee) => employee.name === "周可欣")
    expect(person?.kpiScore).toBe(71)
    const next = changeGrade(model, person!.id, "B")
    const snapshot = buildSnapshot(next.employees, next.rules)
    const sales = snapshot.departments.find((dept) => dept.name === "销售部")!
    expect(sales.grades[0].count).toBe(8)
    expect(sales.grades[0].pct).toBeCloseTo(40, 5)
    expect(snapshot.topExcessPeople).toBe(4)
    expect(topExcessPhrase(snapshot)).toBe("A档多出 4 人")
    expect(snapshot.bottomShortPeople).toBe(2)
    expect(snapshot.poolCalibrated).toBe(snapshot.poolInitial - 2000)
  })

  it("一键建议给出得分、排名和名额依据，采纳后公司与部门同时达标", () => {
    const model = demo()
    const names = namesFor(model.employees, "builtin")
    const suggestions = buildSuggestions(model.employees, model.rules, names)
    const chen = suggestions.find((item) => item.score === 78 && item.department === "销售部")
    expect(chen).toBeTruthy()
    expect(chen?.fromName).toBe("A")
    expect(chen?.toName).toBe("B")
    expect(chen?.rank).toBe(5)
    expect(chen?.gap).toBe(14)
    expect(chen?.reason).toContain("量化得分为 78 分")
    expect(chen?.reason).toContain("第 5 名")
    expect(chen?.reason).toContain("分数断层")
    expect(chen?.reason).toContain("超出上限 4 人")
    expect(suggestions.find((item) => item.score === 98)).toBeUndefined()
    expect(suggestions.filter((item) => item.department === "职能部")).toHaveLength(0)
    const research = suggestions.find((item) => item.department === "研发部")
    expect(research?.reason).toContain("低于下限")
    const applied = applyAllSuggestions(model, names)
    const snapshot = buildSnapshot(applied.employees, applied.rules)
    expect(snapshot.allPass).toBe(true)
    expect(snapshot.deviatingDeptCount).toBe(0)
    expect(snapshot.topExcessPeople).toBe(0)
    expect(snapshot.bottomShortPeople).toBe(0)
    expect(snapshot.departments.find((dept) => dept.name === "销售部")?.grades[0].pct).toBeCloseTo(20, 5)
    expect(snapshot.departments.find((dept) => dept.name === "研发部")?.grades[2].count).toBe(1)
    expect(snapshot.departments.find((dept) => dept.name === "运营部")?.grades[0].pct).toBeCloseTo(20, 5)
    expect(gaugeStatus(snapshot).label).toBe("✅ 全公司校准达标")
    expect(buildSuggestions(applied.employees, applied.rules, names)).toHaveLength(0)
    expect(snapshot.poolCalibrated).toBe(398000)
  })

  it("正在编辑的人员即使不符合筛选，也会留在名单里", () => {
    const employees = demoEmployees()
    const kept = visibleEmployees(employees, { dept: "全部", change: "changed" }, employees[0].id)
    expect(kept.some((employee) => employee.id === employees[0].id)).toBe(true)
    expect(visibleEmployees(employees, { dept: "全部", change: "changed" }, null)).toHaveLength(0)
  })
})

describe("智能列映射", () => {
  it("能模糊匹配常见表头，未匹配时不能开始测算", () => {
    const mapping = autoMapColumns(["员工姓名", "所属部门", "职位", "考核分", "绩效等级"])
    expect(mapping).toMatchObject({
      name: "员工姓名",
      department: "所属部门",
      position: "职位",
      kpiScore: "考核分",
      initialGrade: "绩效等级",
    })
    expect(canConfirmMapping(mapping)).toBe(true)
    const missed = autoMapColumns(["备注", "日期"])
    expect(canConfirmMapping(missed)).toBe(false)
    expect(mappingGaps(missed).length).toBeGreaterThan(0)
  })

  it("得分为空时拒绝导入，不会变成 0 分", () => {
    const headers = ["姓名", "部门", "岗位", "得分", "初评"]
    const mapping = autoMapColumns(headers)
    const result = buildEmployees({
      matrix: [headers, ["测试甲", "销售部", "客户经理", "", "A"]],
      headers,
      mapping,
      grades: defaultRules().grades,
      gradeMap: {},
    })
    expect("errors" in result).toBe(true)
    if ("errors" in result) expect(result.errors.join("")).toContain("不会按 0 分计算")
    expect(parseScore("")).toBeNull()
    expect(parseScore("8.")).toBeNull()
    expect(parseScore(92)).toBe(92)
  })

  it("未识别档位必须对照后才能生成人员", () => {
    const headers = ["姓名", "部门", "岗位", "考核分", "初评"]
    const mapping = autoMapColumns(headers)
    const matrix = [headers, ["测试甲", "销售部", "客户经理", 90, "优秀"]]
    const unknown = unknownGradeValues(matrix, headers, mapping, defaultRules().grades)
    expect(unknown).toEqual(["优秀"])
    const blocked = buildEmployees({
      matrix,
      headers,
      mapping,
      grades: defaultRules().grades,
      gradeMap: {},
    })
    expect("errors" in blocked).toBe(true)
    const accepted = buildEmployees({
      matrix,
      headers,
      mapping,
      grades: defaultRules().grades,
      gradeMap: { 优秀: "A" },
    })
    expect("employees" in accepted).toBe(true)
    if ("employees" in accepted) {
      expect(accepted.employees[0].kpiScore).toBe(90)
      expect(accepted.employees[0].initialGradeId).toBe("A")
    }
  })

  it("岗位可以明确留空，但不能不做选择", () => {
    const headers = ["姓名", "部门", "得分", "初评"]
    const mapping = autoMapColumns(headers)
    expect(mapping.position).toBeNull()
    expect(canConfirmMapping(mapping)).toBe(false)
    const chosen = { ...mapping, position: LEAVE_BLANK }
    expect(canConfirmMapping(chosen)).toBe(true)
    const result = buildEmployees({
      matrix: [headers, ["测试甲", "客服部", 80, "B"]],
      headers,
      mapping: chosen,
      grades: defaultRules().grades,
      gradeMap: {},
    })
    expect("employees" in result).toBe(true)
    if ("employees" in result) expect(result.employees[0].position).toBe("未填写")
  })
})

describe("规则导入导出、恢复默认与等级切换", () => {
  it("导出的规则可以原样导回，非法合计不会替换当前规则", () => {
    const model = demo()
    const custom = withPreset(model.rules, "1261")
    custom.smallDeptThreshold = 6
    custom.policyPrefix = "根据试用制度，"
    const parsed = rulesFromJson(rulesToJson(custom))
    expect("rules" in parsed).toBe(true)
    if ("rules" in parsed) {
      expect(parsed.rules.grades.map((grade) => grade.target)).toEqual([10, 20, 60, 10])
      expect(parsed.rules.smallDeptThreshold).toBe(6)
      expect(parsed.rules.policyPrefix).toBe("根据试用制度，")
    }
    const broken = structuredClone(model.rules)
    broken.grades[1].target = 60
    broken.preset = "custom"
    expect(validateRules(broken).some((item) => item.includes("100%"))).toBe(true)
    expect(replaceRules(model, broken)).toBe(model)
    expect(rulesFromJson("{")).toMatchObject({ error: expect.any(String) })
  })

  it("切换预设时同名等级保持不变，占比合计仍为 100%，恢复默认后回到 2-7-1", () => {
    const model = demo()
    const five = replaceRules(model, withPreset(model.rules, "five"))
    expect(targetSum(five.rules.grades)).toBe(100)
    expect(validateRules(five.rules)).toEqual([])
    const sales = buildSnapshot(five.employees, five.rules).departments.find((dept) => dept.name === "销售部")!
    expect(sales.grades.find((grade) => grade.id === "A")?.pct).toBeCloseTo(45, 5)
    const restored = replaceRules(five, defaultRules())
    expect(restored.rules.preset).toBe("271")
    expect(restored.rules.grades.map((grade) => grade.target)).toEqual([20, 70, 10])
    const again = buildSnapshot(loadBuiltin(restored).employees, restored.rules)
    expect(again.topExcessPeople).toBe(5)
    expect(again.bottomShortPeople).toBe(2)
  })

  it("模板含两行示例，导出保留原名", () => {
    const book = buildTemplateWorkbook()
    const rows = workbookToArray(book)
    expect(rows[0]).toEqual(["员工姓名", "部门", "岗位", "量化KPI得分", "主管初评档位", "奖金基数"])
    expect(rows).toHaveLength(3)
    expect(book.SheetNames).toContain("字段说明")
    const roundTrip = matrixFromWorkbook(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer)
    expect(roundTrip[1]?.[0]).toBe("示例甲")
    const model = demo()
    const exported = buildExportMatrix(model.employees, model.rules)
    expect(exported.some((row) => row[0] === "张明远")).toBe(true)
    expect(exported.some((row) => String(row[0]).includes("*"))).toBe(false)
  })
})

describe("脱敏姓名", () => {
  it("同姓保留末字，完全相同的名字再加序号", () => {
    const model = demo()
    const names = namesFor(model.employees, "builtin")
    const yuan = model.employees.find((employee) => employee.name === "张明远")!
    const yu = model.employees.find((employee) => employee.name === "张天宇")!
    const li = model.employees.find((employee) => employee.name === "李婉清")!
    expect(names[yuan.id]).toBe("张*远")
    expect(names[yu.id]).toBe("张*宇")
    expect(names[li.id]).toBe("李*")
    expect(maskNames([
      { id: "1", name: "测甲" },
      { id: "2", name: "测乙" },
    ])).toEqual({ "1": "测*甲", "2": "测*乙" })
    expect(maskNames([
      { id: "1", name: "测甲" },
      { id: "2", name: "测甲" },
    ])).toEqual({ "1": "测*甲1", "2": "测*甲2" })
  })
})

describe("奖金基数按表内数字原样保留", () => {
  it("替代表头夹具里的 12000 和 11000 不会被改成 10000，系数金额按真实基数计算", () => {
    const bytes = readFileSync(new URL("../../fixtures/import-alt-headers.xlsx", import.meta.url))
    const matrix = matrixFromWorkbook(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
    const headers = headerRowOf(matrix)
    const mapping = autoMapColumns(headers)
    expect(mapping.bonusBase).toBe("奖金基数")
    expect(previewDataRows(matrix).map((item) => item.row[0])).toEqual(["测试甲", "测试乙", "测试丙", "测试丁"])
    const result = buildEmployees({
      matrix,
      headers,
      mapping,
      grades: defaultRules().grades,
      gradeMap: { 优秀: "A", 良好: "B" },
    })
    expect("employees" in result).toBe(true)
    if (!("employees" in result)) return
    const byName = Object.fromEntries(result.employees.map((employee) => [employee.name, employee]))
    expect(byName["测试甲"].bonusBase).toBe(12000)
    expect(byName["测试乙"].bonusBase).toBe(10000)
    expect(byName["测试丙"].bonusBase).toBe(10000)
    expect(byName["测试丁"].bonusBase).toBe(11000)
    expect(parseScore(12000)).toBeNull()
    expect(parseBonusBase(12000)).toBe(12000)
    expect(parseBonusBase(11000)).toBe(11000)
    const rules = cloneRules(defaultRules())
    rules.grades = rules.grades.map((grade) => (grade.id === "A" ? { ...grade, coefficient: 1.3 } : grade))
    const snapshot = buildSnapshot(result.employees, rules)
    expect(byName["测试甲"].bonusBase * 1.3).toBe(15600)
    expect(byName["测试丁"].bonusBase * 1.3).toBe(14300)
    expect(formatMoney(15600).replace(/[^\d]/g, "")).toBe("15600")
    expect(formatMoney(14300).replace(/[^\d]/g, "")).toBe("14300")
    expect(snapshot.poolCalibrated).toBe(12000 * 1.3 + 10000 + 10000 + 11000 * 1.3)
    expect(snapshot.poolCalibrated).not.toBe(4 * 10000 * 1.3)
  })

  it("奖金基数为空时回退 10000，非法值会报错而不是悄悄替换", () => {
    const headers = ["姓名", "部门", "岗位", "得分", "初评", "奖金基数"]
    const mapping = autoMapColumns(headers)
    const blank = buildEmployees({
      matrix: [headers, ["测试甲", "销售部", "客户经理", 90, "A", ""]],
      headers,
      mapping,
      grades: defaultRules().grades,
      gradeMap: {},
    })
    expect("employees" in blank).toBe(true)
    if ("employees" in blank) expect(blank.employees[0].bonusBase).toBe(10000)
    const invalid = buildEmployees({
      matrix: [headers, ["测试甲", "销售部", "客户经理", 90, "A", "待定"]],
      headers,
      mapping,
      grades: defaultRules().grades,
      gradeMap: {},
    })
    expect("errors" in invalid).toBe(true)
    if ("errors" in invalid) expect(invalid.errors.join("")).toContain("不会改成默认 10000")
    const unmapped = { ...mapping, bonusBase: null }
    const fallback = buildEmployees({
      matrix: [headers, ["测试甲", "销售部", "客户经理", 90, "A", 12000]],
      headers,
      mapping: unmapped,
      grades: defaultRules().grades,
      gradeMap: {},
    })
    expect("employees" in fallback).toBe(true)
    if ("employees" in fallback) expect(fallback.employees[0].bonusBase).toBe(10000)
  })
})

describe("放弃未生效修改", () => {
  it("合计不是 100% 的草稿点放弃后，回到当前生效规则并清掉错误", () => {
    const active = cloneRules(defaultRules())
    active.pipDays = 90
    active.policyPrefix = "根据试用制度，"
    active.deptOverrides = { 销售部: { A: { max: 25 } } }
    active.grades = active.grades.map((grade) => (grade.id === "A" ? { ...grade, coefficient: 1.3 } : grade))
    const saved = markCustomIfNeeded(active)
    expect(validateRules(saved)).toEqual([])
    expect(targetSum(saved.grades)).toBe(100)

    const dirty = markCustomIfNeeded({
      ...cloneRules(saved),
      grades: saved.grades.map((grade) => (grade.id === "A" ? { ...grade, target: 30 } : grade)),
    })
    const dirtyErrors = validateRules(dirty)
    expect(targetSum(dirty.grades)).toBe(110)
    expect(dirtyErrors.some((item) => item.includes("100%"))).toBe(true)
    expect(saved.grades.find((grade) => grade.id === "A")?.target).toBe(20)

    const restored = discardUnappliedDraft(saved)
    expect(validateRules(restored)).toEqual([])
    expect(restored.grades.find((grade) => grade.id === "A")?.target).toBe(20)
    expect(targetSum(restored.grades)).toBe(100)
    expect(restored.pipDays).toBe(90)
    expect(restored.policyPrefix).toBe("根据试用制度，")
    expect(restored.deptOverrides["销售部"]?.A?.max).toBe(25)
    expect(restored.grades.find((grade) => grade.id === "A")?.coefficient).toBe(1.3)
    expect(restored.pipDays).not.toBe(defaultRules().pipDays)

    const drawer = readFileSync(new URL("../components/RulesDrawer.tsx", import.meta.url), "utf8")
    expect(drawer).toContain("onClick={abandonUnapplied}")
    expect(drawer).toContain("discardUnappliedDraft(rules)")
    expect(drawer).not.toContain("onClick={() => onCommit(rules)}")
  })
})

describe("文案与按钮一致", () => {
  it("引导和手册使用真实按钮名，并写明页面已载入 40 人演示", () => {
    expect(BANNER_TEXT).toContain("页面已载入 40 人演示，也可点 加载40人演示数据")
    expect(BANNER_TEXT).toContain(UI.manual)
    expect(UI.reloadBuiltin).toBe("加载40人演示数据")
    const manual = MANUAL_TABS.map((tab) => tab.paragraphs.join("\n")).join("\n")
    expect(manual).toContain("页面显示表内原名")
    expect(manual).toContain("放弃未生效修改")
    for (const label of [UI.reloadBuiltin, UI.importSheet, UI.exportResult, UI.rules, UI.suggest, UI.downloadTemplate, UI.exportRules, UI.importRules, UI.restoreRules]) {
      expect(manual).toContain(label)
    }
    expect(manual).toContain("页面已载入 40 人演示，也可点 加载40人演示数据")
    expect(manual).toContain("断网")
    expect(manual).toContain("导入规则(.json)")
  })
})
