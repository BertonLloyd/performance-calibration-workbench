import { useState } from "react"
import { Modal } from "./Modal"
import { buildManagerScript, buildPipScript, pickTalkEmployee } from "../lib/scripts"
import type { Snapshot } from "../lib/distribution"
import type { Suggestion } from "../lib/suggest"
import type { Employee, Rules } from "../lib/types"

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement("textarea")
    area.value = text
    area.setAttribute("readonly", "true")
    area.style.position = "fixed"
    area.style.left = "-9999px"
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand("copy")
    area.remove()
    return ok
  }
}

export function ScriptDialog({
  deptName,
  preferredId,
  snapshot,
  employees,
  rules,
  names,
  suggestions,
  onClose,
}: {
  deptName: string
  preferredId: string | null
  snapshot: Snapshot
  employees: Employee[]
  rules: Rules
  names: Record<string, string>
  suggestions: Suggestion[]
  onClose: () => void
}) {
  const dept = snapshot.departments.find((item) => item.name === deptName)
  const lowestId = rules.grades[rules.grades.length - 1]?.id
  const people = employees.filter((employee) => employee.department === deptName)
  const focusIds = new Set(
    people
      .filter((employee) => employee.calibratedGradeId === lowestId || employee.id === preferredId)
      .map((employee) => employee.id),
  )
  for (const item of suggestions) {
    if (item.department === deptName && item.toId === lowestId) focusIds.add(item.employeeId)
  }
  const pickedId = pickTalkEmployee(employees, rules, deptName, preferredId)?.id ?? ""
  if (pickedId) focusIds.add(pickedId)
  const talkPeople = people.filter((employee) => focusIds.has(employee.id))
  const choices = talkPeople.length > 0 ? talkPeople : people.slice(0, 1)
  const [employeeId, setEmployeeId] = useState(pickedId)
  const [copied, setCopied] = useState("")
  const employee = choices.find((item) => item.id === employeeId) ?? choices[0]
  if (!dept || !employee) return null
  const manager = buildManagerScript({ dept, rules, suggestions, names })
  const pip = buildPipScript({ employee, dept, rules, employees, displayName: names[employee.id] ?? employee.name })

  async function onCopy(kind: string, text: string) {
    const ok = await copyText(text)
    setCopied(ok ? kind : "")
  }

  return (
    <Modal title={`${dept.name}的校准沟通`} onClose={onClose} wide>
      <div className="grid gap-4 lg:grid-cols-2">
        <section>
          <h3 className="font-bold text-navy">给业务主管的校准沟通话术</h3>
          <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-[#F4F0E8] p-3 text-sm leading-relaxed">{manager}</pre>
          <button type="button" className="btn-ghost mt-2" onClick={() => void onCopy("manager", manager)}>
            {copied === "manager" ? "已复制主管话术" : "复制主管话术"}
          </button>
        </section>
        <section>
          <h3 className="font-bold text-navy">给低绩效员工的面谈提纲</h3>
          <label className="mt-2 block text-sm">
            <span className="mr-2 whitespace-nowrap text-[#5E584E]">面谈对象</span>
            <select className="field mt-1 w-auto" value={employee.id} onChange={(event) => setEmployeeId(event.target.value)}>
              {choices.map((person) => (
                <option key={person.id} value={person.id}>
                  {names[person.id]} · {person.position}
                </option>
              ))}
            </select>
          </label>
          <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-[#F4F0E8] p-3 text-sm leading-relaxed">{pip}</pre>
          <button type="button" className="btn-ghost mt-2" onClick={() => void onCopy("pip", pip)}>
            {copied === "pip" ? "已复制面谈提纲" : "复制面谈提纲"}
          </button>
        </section>
      </div>
    </Modal>
  )
}
