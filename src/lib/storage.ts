import { rulesFromJson, rulesToJson } from "./rules"
import type { Rules } from "./types"

export const RULES_KEY = "perf-calibration-rules-v1"
export const BANNER_KEY = "perf-calibration-banner-dismissed-v1"

export function loadStoredRules(): Rules | null {
  if (typeof localStorage === "undefined") return null
  const raw = localStorage.getItem(RULES_KEY)
  if (!raw) return null
  const parsed = rulesFromJson(raw)
  if ("error" in parsed) return null
  return parsed.rules
}

export function storeRules(rules: Rules): void {
  if (typeof localStorage === "undefined") return
  localStorage.setItem(RULES_KEY, rulesToJson(rules))
}

export function bannerDismissed(): boolean {
  if (typeof localStorage === "undefined") return false
  return localStorage.getItem(BANNER_KEY) === "1"
}

export function dismissBannerStore(): void {
  if (typeof localStorage === "undefined") return
  localStorage.setItem(BANNER_KEY, "1")
}
