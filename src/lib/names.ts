import type { DataMode, Employee } from "./types"

export interface NamedPerson {
  id: string
  name: string
}

export function namesFor(employees: Employee[], mode: DataMode): Record<string, string> {
  if (mode === "imported") return Object.fromEntries(employees.map((employee) => [employee.id, employee.name]))
  return maskNames(employees)
}

interface ParsedName {
  surname: string
  last: string
}

function parseName(name: string): ParsedName {
  const chars = Array.from(name.trim())
  if (chars.length === 0) return { surname: "未", last: "" }
  return { surname: chars[0], last: chars[chars.length - 1] }
}

/** 演示数据脱敏。同姓保留末字；仍然撞名时加序号。导入的真实姓名不走这里。 */
export function maskNames(people: NamedPerson[]): Record<string, string> {
  const parsed = people.map((person) => ({ ...person, ...parseName(person.name) }))
  const surnameCount = new Map<string, number>()
  for (const person of parsed) {
    surnameCount.set(person.surname, (surnameCount.get(person.surname) ?? 0) + 1)
  }
  const bases = parsed.map((person) => {
    const repeated = (surnameCount.get(person.surname) ?? 0) > 1
    if (!repeated || !person.last || person.last === person.surname) return `${person.surname}*`
    return `${person.surname}*${person.last}`
  })
  const baseCount = new Map<string, number>()
  for (const base of bases) baseCount.set(base, (baseCount.get(base) ?? 0) + 1)
  const seen = new Map<string, number>()
  const result: Record<string, string> = {}
  parsed.forEach((person, index) => {
    const base = bases[index]
    if ((baseCount.get(base) ?? 0) === 1) {
      result[person.id] = base
      return
    }
    const order = (seen.get(base) ?? 0) + 1
    seen.set(base, order)
    result[person.id] = `${base}${order}`
  })
  return result
}
