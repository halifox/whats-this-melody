export type NeteaseQuality =
  | "standard" | "higher" | "exhigh" | "lossless" | "hires"
  | "jyeffect" | "sky" | "dolby" | "jymaster" | "vivid" | "jysurround"

const aiEnhancedLevels = new Set(["jymaster", "sky", "jyeffect", "vivid", "jysurround"])

export function isAiEnhancedQuality(level?: string) {
  return level !== undefined && aiEnhancedLevels.has(level)
}

export function effectiveNeteaseQuality(level: NeteaseQuality, disableAiAudio = false): Exclude<NeteaseQuality, "jysurround"> {
  if (disableAiAudio && isAiEnhancedQuality(level)) return "hires"
  return level === "jysurround" ? "vivid" : level
}
