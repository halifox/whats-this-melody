import { afterEach, expect, test, vi } from "vitest"
import { verifyCookieLogin, verifyUidLogin } from "./library-session"

afterEach(() => vi.unstubAllGlobals())

test("validates an encoded manual cookie through the profile endpoint before accepting it", async () => {
  const fetchFixture = vi.fn<(input: string, init: RequestInit) => Promise<Response>>(async () => Response.json({
    code: 200, profile: { userId: 19, nickname: "小林" },
  }))
  vi.stubGlobal("fetch", fetchFixture)
  await expect(verifyCookieLogin("MUSIC_U%3Dfixture%3B")).resolves.toMatchObject({
    profile: { id: "19", name: "小林" },
  })
  const request = new URL(String(fetchFixture.mock.calls[0]?.[0]), "https://test.invalid")
  expect(request.pathname).toBe("/api/netease/user/account")
  expect(request.searchParams.has("cookie")).toBe(false)
  expect(new URLSearchParams(String(fetchFixture.mock.calls[0]?.[1].body)).get("cookie")).toBe("MUSIC_U=fixture;os=pc;")
})

test("rejects a cookie without an active NetEase profile", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ code: 200, profile: null }))
  await expect(verifyCookieLogin("MUSIC_U=expired;")).rejects.toThrow("登录已过期")
})

test("UID opens the public profile without sending a session cookie", async () => {
  vi.stubGlobal("localStorage", { getItem: () => "existing-session" })
  const fetchFixture = vi.fn<(input: string, init: RequestInit) => Promise<Response>>(async () => Response.json({
    code: 200, profile: { userId: 9, nickname: "小郑" },
  }))
  vi.stubGlobal("fetch", fetchFixture)
  await expect(verifyUidLogin("9")).resolves.toMatchObject({ id: "9", name: "小郑" })
  const request = new URL(String(fetchFixture.mock.calls[0]?.[0]), "https://test.invalid")
  expect(request.pathname).toBe("/api/netease/user/detail")
  expect(request.searchParams.get("cookie")).toBeNull()
})
