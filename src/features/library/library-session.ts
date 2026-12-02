import { neteaseAxios as axios } from "@/lib/browser-http"
import { secureMediaUrl } from "@/lib/netease"

export class LibrarySessionExpiredError extends Error {
  constructor() {
    super("登录已过期，请重新登录")
  }
}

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
  const { data: response } = await axios.get<ProfileResponse>("/user/account", {
    params: { cookie, timestamp: Date.now() }, signal, netease: { noCookie: true },
  })
  const profile = profileFromResponse(response)
  if (!profile) throw new LibrarySessionExpiredError()
  return { cookie, profile }
}

export async function verifyUidLogin(id: string, signal?: AbortSignal) {
  if (!/^\d+$/.test(id)) throw new Error("请输入数字 UID")
  const { data: response } = await axios.get<ProfileResponse>("/user/detail", {
    params: { uid: id, timestamp: Date.now() }, signal, netease: { noCookie: true },
  })
  const profile = profileFromResponse(response)
  if (!profile) throw new Error(response.message || "找不到该用户")
  return profile
}

export const librarySessionKey = "music.library.active"
export const libraryAccountsKey = "music.library.accounts"

function readStorage<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(key) ?? "null") as T ?? fallback
  } catch {
    return fallback
  }
}

function isLibrarySession(value: unknown): value is LibrarySession {
  if (!value || typeof value !== "object" || !("mode" in value) || !("profile" in value)) return false
  const profile = value.profile
  if (!profile || typeof profile !== "object" || !("id" in profile) || !("name" in profile)
    || typeof profile.id !== "string" || typeof profile.name !== "string") return false
  if (value.mode === "uid") return true
  return ["cookie", "qr", "phone"].includes(String(value.mode)) && "cookie" in value
    && typeof value.cookie === "string" && /^MUSIC_U=[^;\s]+;/.test(value.cookie)
    && "refreshedAt" in value && typeof value.refreshedAt === "number"
}

export function readStoredSession() {
  const session = readStorage<unknown>(librarySessionKey, null)
  return isLibrarySession(session) ? session : null
}

export function readSavedAccounts() {
  const accounts = readStorage<unknown>(libraryAccountsKey, [])
  return Array.isArray(accounts)
    ? accounts.filter((account): account is AccountSession => isLibrarySession(account) && account.mode !== "uid")
    : []
}

export function storeSession(session: LibrarySession | null) {
  if (session) globalThis.localStorage?.setItem(librarySessionKey, JSON.stringify(session))
  else globalThis.localStorage?.removeItem(librarySessionKey)
}

export function storeAccounts(accounts: AccountSession[]) {
  globalThis.localStorage?.setItem(libraryAccountsKey, JSON.stringify(accounts))
}

export async function restoreSession(session: LibrarySession, signal?: AbortSignal): Promise<LibrarySession> {
  if (session.mode === "uid") return { ...session, profile: await verifyUidLogin(session.profile.id, signal) }
  const { data: { data } } = await axios.get<{ data?: ProfileResponse }>("/login/status", {
    params: { cookie: session.cookie, timestamp: Date.now() }, signal, netease: { noCookie: true },
  })
  const profile = data && profileFromResponse({ ...data, code: data.code ?? 200 })
  if (!profile) throw new LibrarySessionExpiredError()
  let { cookie, refreshedAt } = session
  if (Date.now() - refreshedAt > 3 * 24 * 60 * 60 * 1000) {
    const { data: result } = await axios.get<{ code: number; cookie?: string }>("/login/refresh", {
      params: { cookie, timestamp: Date.now() }, signal, netease: { noCookie: true },
    })
    if (result.code === 200 && result.cookie) {
      cookie = normalizeCookie(result.cookie)
      refreshedAt = Date.now()
    }
  }
  return { ...session, cookie, refreshedAt, profile: { ...session.profile, ...profile } }
}
