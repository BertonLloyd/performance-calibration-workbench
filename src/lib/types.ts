export interface GradeDef {
  id: string
  name: string
  /** 目标占比，单位是百分点，各项合计应为 100 */
  target: number
  /** 下限占比 */
  min: number
  /** 上限占比 */
  max: number
  coefficient: number
}

export interface GradeOverride {
  min?: number
  max?: number
}

export type PresetId = "271" | "1261" | "five" | "custom"

export interface Rules {
  preset: PresetId
  grades: GradeDef[]
  smallDeptExempt: boolean
  /** 人数少于该值时豁免强制分布 */
  smallDeptThreshold: number
  deptOverrides: Record<string, Record<string, GradeOverride>>
  coefficientEnabled: boolean
  policyPrefix: string
  pipDays: 30 | 60 | 90
}

export interface Employee {
  id: string
  name: string
  department: string
  position: string
  kpiScore: number
  initialGradeId: string
  calibratedGradeId: string
  bonusBase: number
}

export type DataMode = "builtin" | "imported"

export interface Model {
  rules: Rules
  employees: Employee[]
  mode: DataMode
}
