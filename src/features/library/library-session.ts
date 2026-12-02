import { netease, secureMediaUrl } from "@/lib/netease"

export type LoginMode = "qr" | "phone" | "cookie" | "uid"

interface RemoteProfile {
  userId?: number | string
  nickname?: string
  avatarUrl?: string
  vipType?: number
}

export interface LibraryProfile {
  id: string
  name: string
  avatar?: string
  level?: number
  vipType?: number
}

export interface AccountSession {
  mode: Exclude<LoginMode, "uid">
  profile: LibraryProfile
  cookie: string
  refreshedAt: number
}

export interface PublicSession {
  mode: "uid"
  profile: LibraryProfile
}

export type LibrarySession = AccountSession | PublicSession

interface ProfileResponse {
  code?: number
  profile?: RemoteProfile | null
  level?: number
  message?: string
}

function profileFromResponse(response: ProfileResponse) {
  const { profile, level } = response
  return response.code === 200 && profile?.userId ? {
    id: String(profile.userId),
    name: profile.nickname || "网易云音乐用户",
    avatar: secureMediaUrl(profile.avatarUrl),
    level,
    vipType: profile.vipType,
  } : null
}

function normalizeCookie(input: string) {
  let cookie = input.trim()
  try {
    cookie = decodeURIComponent(cookie)
  } catch {
    // 登录响应可能包含未转义的百分号。
  }
  const token = /(?:^|;\s*)MUSIC_U=([^;\s]+)/.exec(cookie)?.[1]
  if (!token) throw new Error("Cookie 必须包含有效的 MUSIC_U")
  return `MUSIC_U=${token};os=pc;`
}

export async function verifyCookieLogin(input: string, signal?: AbortSignal) {
  const cookie = normalizeCookie(input)
  const response = await netease<ProfileResponse>("/user/account", { cookie, timestamp: Date.now() }, { signal, noCookie: true })
  const profile = profileFromResponse(response)
  if (!profile) throw new Error("登录已过期，请重新登录")
  return { cookie, profile }
}

export async function verifyUidLogin(id: string, signal?: AbortSignal) {
  if (!/^\d+$/.test(id)) throw new Error("请输入数字 UID")
  const response = await netease<ProfileResponse>("/user/detail", { uid: id, timestamp: Date.now() }, { signal, noCookie: true })
  const profile = profileFromResponse(response)
  if (!profile) throw new Error(response.message || "找不到该用户")
  return profile
}

const sessionKey = "music.library.active"
const accountsKey = "music.library.accounts"

function readStorage<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(key) ?? "null") as T ?? fallback
  } catch {
    return fallback
  }
}

export function readStoredSession() {
  return readStorage<LibrarySession | null>(sessionKey, null)
}

export function readSavedAccounts() {
  return readStorage<AccountSession[]>(accountsKey, [])
}

export function storeSession(session: LibrarySession | null) {
  if (session) globalThis.localStorage?.setItem(sessionKey, JSON.stringify(session))
  else globalThis.localStorage?.removeItem(sessionKey)
}

export function storeAccounts(accounts: AccountSession[]) {
  globalThis.localStorage?.setItem(accountsKey, JSON.stringify(accounts))
}

export async function restoreSession(session: LibrarySession, signal?: AbortSignal): Promise<LibrarySession> {
  if (session.mode === "uid") return { ...session, profile: await verifyUidLogin(session.profile.id, signal) }
  const { data } = await netease<{ data?: ProfileResponse }>("/login/status", {
    cookie: session.cookie, timestamp: Date.now(),
  }, { signal, noCookie: true })
  const profile = data && profileFromResponse({ ...data, code: data.code ?? 200 })
  if (!profile) throw new Error("登录已过期，请重新登录")
  let { cookie, refreshedAt } = session
  if (Date.now() - refreshedAt > 3 * 24 * 60 * 60 * 1000) {
    const result = await netease<{ code: number; cookie?: string }>("/login/refresh", {
      cookie, timestamp: Date.now(),
    }, { signal, noCookie: true })
    if (result.code === 200 && result.cookie) {
      cookie = normalizeCookie(result.cookie)
      refreshedAt = Date.now()
    }
  }
  return { ...session, cookie, refreshedAt, profile: { ...session.profile, ...profile } }
}
