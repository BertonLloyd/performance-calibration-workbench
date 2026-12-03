import { useLayoutEffect, useRef } from "react"
import { UI } from "../content/copy"

export function Header({
  compact,
  onReloadBuiltin,
  onImport,
  onExport,
  onOpenRules,
  onOpenManual,
}: {
  compact: boolean
  onReloadBuiltin: () => void
  onImport: () => void
  onExport: () => void
  onOpenRules: () => void
  onOpenManual: () => void
}) {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const apply = () => document.documentElement.style.setProperty("--app-header-h", `${node.offsetHeight}px`)
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(node)
    return () => observer.disconnect()
  }, [compact])

  return (
    <header ref={ref} className={`sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur ${compact ? "py-1.5" : "py-2.5"}`}>
      <div className="mx-auto flex max-w-[1200px] flex-col gap-2 px-3 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-[15px] font-bold leading-tight text-navy lg:whitespace-nowrap lg:text-lg">
              <span className="whitespace-nowrap">{UI.titleLead}</span>
              <span className="whitespace-nowrap lg:ml-2">{UI.titleTail}</span>
            </h1>
            <button type="button" className="btn-quiet shrink-0 px-2 text-sm lg:hidden" onClick={onOpenManual}>
              {UI.manual}
            </button>
          </div>
          {!compact && <p className="mt-1 whitespace-nowrap text-xs text-[#5E584E]">{UI.privacy}</p>}
        </div>
        <div className="flex flex-col gap-2 lg:items-end">
          <button type="button" className="btn-quiet hidden self-end px-2 text-sm lg:inline-flex" onClick={onOpenManual}>
            {UI.manual}
          </button>
          <div className="flex flex-wrap gap-2 lg:justify-end">
            <button type="button" className="btn-primary" onClick={onReloadBuiltin}>
              {UI.reloadBuiltin}
            </button>
            <button type="button" className="btn-ghost" onClick={onImport}>
              {UI.importSheet}
            </button>
            <button type="button" className="btn-ghost" onClick={onExport}>
              {UI.exportResult}
            </button>
            <button type="button" className="btn-ghost" onClick={onOpenRules}>
              {UI.rules}
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}
