export function trimNum(n: number): string {
  if (!Number.isFinite(n)) return "0"
  const rounded = Math.round(n * 10) / 10
  if (Math.abs(rounded - Math.round(rounded)) < 1e-6) return String(Math.round(rounded))
  return rounded.toFixed(1)
}

export function formatPct(pct: number): string {
  return `${trimNum(pct)}%`
}

export function formatMoney(n: number): string {
  const rounded = Math.round(n * 100) / 100
  return rounded.toLocaleString("zh-CN", { maximumFractionDigits: 2 })
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}
