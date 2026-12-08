import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createQqSessionResolver, getQqToken } from "./session"
import { deriveAndroidDevice } from "./device"

beforeEach(() => {
  const values = new Map<string, string>()
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
})
afterEach(() => vi.unstubAllGlobals())

it("keeps the QQ session in browser storage and removes it on logout", async () => {
  const device = await deriveAndroidDevice("test-device")
  const first = createQqSessionResolver("test-device")
  const token = await first.issue({
    credential: { musicid: 42, loginType: 6, musickey: "test", refresh_key: "test-refresh" },
    device, expiresAt: Date.now() + 12 * 60 * 60 * 1000,
  })
  expect(getQqToken()).toBe(token)
  const next = createQqSessionResolver("test-device")
  expect((await next.resolve(token))?.credential.musicid).toBe(42)
  const refresh = vi.fn(async () => ({ musicid: 42, loginType: 6, musickey: "renewed" }))
  expect((await next.rotate?.(token, refresh))?.rotated).toBe(true)
  expect((await next.resolve(token))?.credential.musickey).toBe("renewed")
  await next.revoke(token)
  expect(getQqToken()).toBeUndefined()
  expect(await first.resolve(token)).toBeNull()
})

it("keeps the existing expiry when QQ returns the same key without an expiry", async () => {
  const device = await deriveAndroidDevice("test-device")
  const session = createQqSessionResolver("test-device")
  const credential = { musicid: 42, loginType: 2, musickey: "test", refresh_key: "test-refresh" }
  const expiresAt = Date.now() + 120_000
  const token = await session.issue({ credential, device, expiresAt })
  const rotation = await session.rotate?.(token, async () => credential)
  expect(rotation).toEqual({ token, expiresAt, rotated: false, reason: "unchanged" })
  expect((await session.resolve(token))?.expiresAt).toBe(expiresAt)
})
