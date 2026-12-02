export function parseCookies(cookie = ""): Record<string, string> {
  const result: Record<string, string> = Object.create(null)
  for (const part of cookie.split(";")) {
    const equals = part.indexOf("=")
    if (equals < 1) continue
    const key = part.slice(0, equals).trim()
    if (!/^[!#$%&'*+\-.^_`|~\w]+$/.test(key)) continue
    const value = part.slice(equals + 1).trim()
    try {
      result[key] = decodeURIComponent(value)
    } catch {
      result[key] = value
    }
  }
  return result
}

export function hasNeteaseSession(cookie?: string): boolean {
  return Boolean(parseCookies(cookie).MUSIC_U?.trim())
}

export function serializeCookies(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
    .join("; ")
}
