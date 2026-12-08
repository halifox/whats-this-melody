import { z } from "zod"
import { readLocalJson } from "@/lib/local-storage"
import { authSessionExpiryAt, credentialExpiryAt } from "./upstream/services/auth/credentialExpiry"
import type { SessionResolver } from "./upstream/services/auth/qrTypes"
import { deriveAndroidDevice } from "./device"

const sessionKey = "music.qq.session"
const deviceKey = "music.qq.device"
const credentialSchema = z.object({
  musicid: z.union([z.string().min(1), z.number()]),
  musickey: z.string().min(1),
  loginType: z.number(),
  str_musicid: z.string().optional().catch(undefined),
  encryptUin: z.string().optional().catch(undefined),
  nick: z.string().optional().catch(undefined),
  nickname: z.string().optional().catch(undefined),
  logo: z.string().optional().catch(undefined),
  avatarUrl: z.string().optional().catch(undefined),
  refresh_key: z.string().optional().catch(undefined),
  refresh_token: z.string().optional().catch(undefined),
  openid: z.string().optional().catch(undefined),
  unionid: z.string().optional().catch(undefined),
  access_token: z.string().optional().catch(undefined),
})
const sessionSchema = z.object({
  token: z.string(), credential: credentialSchema, expiresAt: z.number(), signedInAt: z.number(),
})
const lifetime = 30 * 24 * 60 * 60 * 1000

type SavedSession = z.infer<typeof sessionSchema>
let memorySession: SavedSession | null = null
let storageUnavailable = false
let deviceId: string | undefined

export function qqBrowserDeviceId() {
  if (deviceId) return deviceId
  const saved = readLocalJson(deviceKey)
  deviceId = typeof saved === "string" ? saved : crypto.randomUUID()
  try {
    localStorage.setItem(deviceKey, JSON.stringify(deviceId))
  } catch {
    // The device identity still works for the current tab.
  }
  return deviceId
}

function currentSession() {
  let parsed: SavedSession | null
  try {
    parsed = storageUnavailable
      ? memorySession
      : sessionSchema.safeParse(JSON.parse(localStorage.getItem(sessionKey) ?? "null")).data ?? null
  } catch {
    parsed = memorySession
  }
  return parsed && parsed.expiresAt > Date.now() ? parsed : null
}

function save(session: SavedSession | null) {
  memorySession = session
  try {
    if (session) localStorage.setItem(sessionKey, JSON.stringify(session))
    else localStorage.removeItem(sessionKey)
    storageUnavailable = false
  } catch {
    storageUnavailable = true
  }
}

export function getQqToken() {
  return currentSession()?.token
}

export function clearQqSession() {
  save(null)
}

function resolve(token?: string) {
  const session = currentSession()
  return session?.token === token ? session : null
}

export function createQqSessionResolver(deviceId: string): SessionResolver {
  return {
    mode: "stored",
    async issue({ credential, expiresAt }) {
      const token = crypto.randomUUID()
      save({ token, credential: credentialSchema.parse(credential), expiresAt, signedInAt: Date.now() })
      return token
    },
    async resolve(token) {
      const session = resolve(token)
      if (!session) return null
      return { ...session, device: await deriveAndroidDevice(deviceId) }
    },
    async revoke(token) {
      if (resolve(token)) save(null)
    },
    async rotate(token, refreshCredential) {
      const session = resolve(token)
      if (!session) return null
      const { expiresAt, signedInAt, credential } = session
      const now = Date.now()
      const unchanged = { token, expiresAt, rotated: false }
      const limit = signedInAt + lifetime
      if (expiresAt >= limit) return { ...unchanged, reason: "unchanged" }
      if (!credential.refresh_key && !credential.refresh_token) return { ...unchanged, reason: "no-refresh-credential" }
      try {
        const renewed = await refreshCredential({ token, expiresAt, credential, device: await deriveAndroidDevice(deviceId) })
        const current = resolve(token)
        if (!current) return null
        if (current.credential.musickey !== credential.musickey || current.expiresAt !== expiresAt) {
          return { token, expiresAt: current.expiresAt, rotated: false, reason: "unchanged" }
        }
        const changedKey = renewed.musickey !== credential.musickey
        const nextExpiry = changedKey || credentialExpiryAt(renewed) !== null
          ? Math.min(authSessionExpiryAt(renewed, now), limit) : expiresAt
        if (!changedKey && nextExpiry <= expiresAt) return { ...unchanged, reason: "unchanged" }
        save({ ...session, credential: credentialSchema.parse({ ...credential, ...renewed }), expiresAt: nextExpiry })
        return { token, expiresAt: nextExpiry, rotated: true }
      } catch {
        return { ...unchanged, reason: "refresh-failed" }
      }
    },
  }
}
