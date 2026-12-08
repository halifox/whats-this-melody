import { z } from "zod"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { readLocalJson } from "@/lib/local-storage"
import { secureMediaUrl } from "@/features/netease/tracks"

export class LibrarySessionExpiredError extends Error {
  constructor() {
    super("登录已过期，请重新登录")
  }
}

export type LoginMode = "qr" | "phone" | "cookie" | "uid"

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

export const uidSchema = z.string("请输入数字 UID").regex(/^\d+$/, "请输入数字 UID")
const profileResponseSchema = z.object({
  code: z.unknown().optional(),
  profile: z.object({
    userId: z.union([z.string(), z.number()]),
    nickname: z.string().optional().catch(undefined),
    avatarUrl: z.string().optional().catch(undefined),
    vipType: z.number().optional().catch(undefined),
  }).nullish().catch(undefined),
  level: z.number().optional().catch(undefined),
  message: z.string().optional().catch(undefined),
})
const loginStatusSchema = z.object({ data: profileResponseSchema })
const loginRefreshSchema = z.object({ code: z.literal(200), cookie: z.string().min(1) })

function profileFromResponse(response: z.infer<typeof profileResponseSchema> | undefined): LibraryProfile | null {
  const { profile, level } = response ?? {}
  return response?.code === 200 && profile?.userId ? {
    id: String(profile.userId),
    name: profile.nickname || "网易云音乐用户",
    avatar: secureMediaUrl(profile.avatarUrl),
    level,
    vipType: profile.vipType,
  } : null
}

const invalidCookieMessage = "Cookie 必须包含有效的 MUSIC_U"
export const cookieLoginSchema = z.string(invalidCookieMessage).trim().transform((input, ctx) => {
  let cookie = input
  try {
    cookie = decodeURIComponent(cookie)
  } catch {
    // 登录响应可能包含未转义的百分号。
  }
  const token = /(?:^|;\s*)MUSIC_U=([^;\s]+)/.exec(cookie)?.[1]
  if (!token) {
    ctx.addIssue({ code: "custom", message: invalidCookieMessage })
    return z.NEVER
  }
  return `MUSIC_U=${token};`
})

function normalizeCookie(input: string) {
  const parsed = cookieLoginSchema.safeParse(input)
  if (!parsed.success) throw new Error(invalidCookieMessage)
  return parsed.data
}

export async function verifyCookieLogin(input: string, signal?: AbortSignal) {
  const cookie = normalizeCookie(input)
  const { data } = await axios.get<unknown>("/user/account", {
    params: { cookie, timestamp: Date.now() }, signal, netease: { noCookie: true },
  })
  const profile = profileFromResponse(profileResponseSchema.safeParse(data).data)
  if (!profile) throw new LibrarySessionExpiredError()
  return { cookie, profile }
}

export async function verifyUidLogin(id: string, signal?: AbortSignal) {
  if (!uidSchema.safeParse(id).success) throw new Error("请输入数字 UID")
  const { data } = await axios.get<unknown>("/user/detail", {
    params: { uid: id, timestamp: Date.now() }, signal, netease: { noCookie: true },
  })
  const response = profileResponseSchema.safeParse(data).data
  const profile = profileFromResponse(response)
  if (!profile) throw new Error(response?.message || "找不到该用户")
  return profile
}

export const librarySessionKey = "music.library.active"
export const libraryAccountsKey = "music.library.accounts"

const storedProfileSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  avatar: z.string().optional().catch(undefined),
  level: z.number().optional().catch(undefined),
  vipType: z.number().optional().catch(undefined),
})

const storedAccountSchema = z.looseObject({
  mode: z.enum(["cookie", "qr", "phone"]),
  profile: storedProfileSchema,
  cookie: z.string().regex(/^MUSIC_U=[^;\s]+;/),
  refreshedAt: z.number(),
})

const storedSessionSchema = z.discriminatedUnion("mode", [
  storedAccountSchema,
  z.looseObject({ mode: z.literal("uid"), profile: storedProfileSchema }),
])
const savedAccountsSchema = z.array(storedAccountSchema.nullable().catch(null))

export function readStoredSession(): LibrarySession | null {
  return storedSessionSchema.safeParse(readLocalJson(librarySessionKey)).data ?? null
}

export function readSavedAccounts(): AccountSession[] {
  const accounts = savedAccountsSchema.safeParse(readLocalJson(libraryAccountsKey)).data
  return accounts?.filter((account) => account !== null) ?? []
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
  const { data: response } = await axios.get<unknown>("/login/status", {
    params: { cookie: session.cookie, timestamp: Date.now() }, signal, netease: { noCookie: true },
  })
  const data = loginStatusSchema.safeParse(response).data?.data
  const profile = data && profileFromResponse({ ...data, code: data.code ?? 200 })
  if (!profile) throw new LibrarySessionExpiredError()
  let { cookie, refreshedAt } = session
  if (Date.now() - refreshedAt > 3 * 24 * 60 * 60 * 1000) {
    const { data: refresh } = await axios.get<unknown>("/login/refresh", {
      params: { cookie, timestamp: Date.now() }, signal, netease: { noCookie: true },
    })
    const result = loginRefreshSchema.safeParse(refresh).data
    if (result) {
      cookie = normalizeCookie(result.cookie)
      refreshedAt = Date.now()
    }
  }
  return { ...session, cookie, refreshedAt, profile: { ...session.profile, ...profile } }
}
