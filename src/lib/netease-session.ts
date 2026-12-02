let activeCookie = ""

export function getNeteaseCookie() {
  return activeCookie
}

export function setNeteaseCookie(cookie?: string | null) {
  if (!cookie?.trim()) {
    activeCookie = ""
    return
  }

  const raw = cookie.trim()
  let decoded = raw
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    // A platform cookie may contain a literal percent sign.
  }
  const token = /(?:^|;\s*)MUSIC_U=([^;]+)(?:;|$)/.exec(decoded)?.[1]
    ?? (/^[^;=]+$/.test(raw) ? raw : undefined)
  if (!token) throw new Error("网易云音乐会话缺少 MUSIC_U")
  activeCookie = `MUSIC_U=${token};os=pc;`
}

export class NeteaseHttpError extends Error {
  readonly status: number
  readonly data: unknown

  constructor(status: number, data: unknown) {
    const message = typeof data === "object" && data !== null && "message" in data && typeof data.message === "string"
      ? data.message
      : `网易云音乐请求失败 (${status})`
    super(message)
    this.name = "NeteaseHttpError"
    this.status = status
    this.data = data
  }
}

