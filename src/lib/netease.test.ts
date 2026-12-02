import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { catalogRequest, netease, NeteaseHttpError, setNeteaseCookie } from "./netease"

beforeEach(() => {
  vi.stubEnv("VITE_API_URL", "/api/netease")
})
afterEach(() => {
  setNeteaseCookie()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test("uses only the active tab's session in a cache-bypassed POST body", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json({ code: 200 }))
  vi.stubGlobal("fetch", fetch)
  const storage = { getItem: vi.fn(() => "different-tab-session") }
  vi.stubGlobal("localStorage", storage)
  setNeteaseCookie("MUSIC_U=active-tab-session")
  const data = new URLSearchParams({ ids: "15,17" })

  await netease("/song/detail", { timestamp: 1 }, { method: "POST", body: data })
  const [url, options] = fetch.mock.calls[0]
  expect(url).toBe("/api/netease/song/detail?timestamp=1")
  expect(options?.method).toBe("POST")
  expect(options?.credentials).toBe("omit")
  expect(options?.headers).toEqual({ "x-apicache-bypass": "true" })
  expect((options?.body as URLSearchParams).get("cookie")).toBe("MUSIC_U=active-tab-session;os=pc;")
  expect((options?.body as URLSearchParams).get("ids")).toBe("15,17")
  expect(data.has("cookie")).toBe(false)
  expect(storage.getItem).not.toHaveBeenCalled()

  await netease("/search/hot/detail", { cookie: "" })
  expect(fetch.mock.calls[1][1]).toMatchObject({ method: "GET", body: undefined, credentials: "omit" })
})

test("preserves multipart payloads and isolates cross-origin body-authenticated cache keys", async () => {
  vi.stubEnv("VITE_API_URL", "https://service.example.org")
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json({ code: 200 }))
  vi.stubGlobal("fetch", fetch)
  setNeteaseCookie("MUSIC_U=default-token")
  const body = new FormData()
  body.set("songFile", new File(["audio-fixture"], "song.mp3", { type: "audio/mpeg" }))

  const first = netease("/cloud", { cookie: "MUSIC_U=explicit-token;" }, { body, noCookie: true, method: "POST" })
  const second = netease("/cloud", {}, { body, method: "POST" })
  await Promise.all([first, second])

  const [firstUrl, firstOptions] = fetch.mock.calls[0]
  const [secondUrl, secondOptions] = fetch.mock.calls[1]
  expect(firstUrl).not.toBe(secondUrl)
  expect(firstUrl).toMatch(/^https:\/\/service\.example\.org\/cloud\?_request=[0-9a-f]{32}$/)
  expect(secondUrl).not.toContain("default-token")
  expect(firstOptions?.headers).toBeUndefined()
  expect((firstOptions?.body as FormData).get("cookie")).toBe("MUSIC_U=explicit-token;")
  expect((secondOptions?.body as FormData).get("cookie")).toBe("MUSIC_U=default-token;os=pc;")
  expect((firstOptions?.body as FormData).get("songFile")).toMatchObject({ name: "song.mp3", type: "audio/mpeg" })
  expect(body.has("cookie")).toBe(false)
})

test("honors timeout and caller cancellation and preserves special service codes by default", async () => {
  const timeout = new AbortController()
  const caller = new AbortController()
  const makeTimeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal)
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json({ code: 801 }))
  vi.stubGlobal("fetch", fetch)

  await expect(netease("/login/qr/check", {}, { signal: caller.signal })).resolves.toEqual({ code: 801 })
  expect(makeTimeout).toHaveBeenCalledWith(15000)
  const usedSignal = fetch.mock.calls[0][1]?.signal
  expect(usedSignal?.aborted).toBe(false)
  caller.abort()
  expect(usedSignal?.aborted).toBe(true)
  await expect(catalogRequest("/cloudsearch")).rejects.toMatchObject({ name: "NeteaseHttpError", status: 801 })
  await expect(catalogRequest("/cloudsearch")).rejects.toBeInstanceOf(NeteaseHttpError)
})
