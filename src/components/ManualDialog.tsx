import { useState } from "react"
import { MANUAL_TABS } from "../content/copy"
import { Modal } from "./Modal"

export function ManualDialog({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState(MANUAL_TABS[0].id)
  const current = MANUAL_TABS.find((item) => item.id === tab) ?? MANUAL_TABS[0]
  return (
    <Modal title="使用手册" onClose={onClose} wide>
      <div className="flex gap-2 overflow-x-auto pb-2">
        {MANUAL_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={item.id === current.id ? "btn-primary" : "btn-ghost"}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="mt-3 space-y-3 text-sm leading-relaxed">
        {current.paragraphs.map((paragraph) => (
          <p key={paragraph.slice(0, 24)}>{paragraph}</p>
        ))}
      </div>
    </Modal>
  )
}
