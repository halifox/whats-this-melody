import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { readNeteaseCookie, stubNeteaseFetch } from "../../../tests/support/netease-fetch"
import { libraryAccountsKey, librarySessionKey, readSavedAccounts, readStoredSession, verifyCookieLogin, verifyUidLogin } from "./library-session"

beforeEach(() => vi.stubGlobal("location", new URL("https://music.test")))
afterEach(() => vi.unstubAllGlobals())

test("restores valid saved accounts alongside corrupt entries and keeps their exact IDs", () => {
  const profile = { id: "90071992547409921", name: "旧账号", avatar: "https://music.test/avatar" }
  const legacyAccount = { mode: "cookie", profile, cookie: "MUSIC_U=fixture; legacy=1;", refreshedAt: 0 }
  const qrAccount = { mode: "qr", profile: { ...profile, level: 2 }, cookie: "MUSIC_U=qr;", refreshedAt: 1 }
  const publicSession = { mode: "uid", profile }
  const storage = new Map([
    [librarySessionKey, JSON.stringify(publicSession)],
    [libraryAccountsKey, JSON.stringify([
      legacyAccount,
      null,
      { ...legacyAccount, refreshedAt: "1" },
      { ...legacyAccount, cookie: "MUSIC_A=guest;" },
      publicSession,
      qrAccount,
    ])],
  ])
  vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) })

  expect(readStoredSession()).toEqual(publicSession)
  expect(readSavedAccounts()).toEqual([legacyAccount, qrAccount])
})

test("keeps the requested UID and upstream message exact when a public profile is unavailable", async () => {
  const id = "90071992547409921"
  const fetchFixture = vi.fn<(input: Request) => Promise<Response>>(async () => Response.json({
    code: 200,
    message: "系统繁忙",
    profile: { userId: null },
  }))
  stubNeteaseFetch(fetchFixture)

  await expect(verifyUidLogin(id)).rejects.toThrow("系统繁忙")
  expect(new URL(fetchFixture.mock.calls[0][0].url).pathname).toBe(`/api/netease-proxy/xeapi/v1/user/detail/${id}`)
})

test("validates an encoded manual cookie through the profile endpoint before accepting it", async () => {
  const fetchFixture = vi.fn<(input: Request) => Promise<Response>>(async () => Response.json({
    code: 200, profile: { userId: 19, nickname: "小林" },
  }))
  stubNeteaseFetch(fetchFixture)
  await expect(verifyCookieLogin("MUSIC_U%3Dfixture%3B")).resolves.toMatchObject({
    cookie: "MUSIC_U=fixture;",
    profile: { id: "19", name: "小林" },
  })
  const request = new URL(fetchFixture.mock.calls[0][0].url)
  expect(request.pathname).toBe("/api/netease-proxy/xeapi/nuser/account/get")
  expect(request.searchParams.has("cookie")).toBe(false)
  expect(readNeteaseCookie(fetchFixture.mock.calls[0][0])).toContain("MUSIC_U=fixture")
})

test("rejects a cookie without an active NetEase profile", async () => {
  stubNeteaseFetch(async () => Response.json({ code: 200, profile: null }))
  await expect(verifyCookieLogin("MUSIC_U=expired;")).rejects.toThrow("登录已过期")
})

test("UID opens the public profile without sending a session cookie", async () => {
  vi.stubGlobal("localStorage", { getItem: () => "existing-session" })
  const fetchFixture = vi.fn<(input: Request) => Promise<Response>>(async () => Response.json({
    code: 200, profile: { userId: 9, nickname: "小郑" },
  }))
  stubNeteaseFetch(fetchFixture)
  await expect(verifyUidLogin("9")).resolves.toMatchObject({ id: "9", name: "小郑" })
  const request = new URL(fetchFixture.mock.calls[0][0].url)
  expect(request.pathname).toBe("/api/netease-proxy/xeapi/v1/user/detail/9")
  expect(request.searchParams.get("cookie")).toBeNull()
  expect(readNeteaseCookie(fetchFixture.mock.calls[0][0])).not.toContain("MUSIC_U=")
})
