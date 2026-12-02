import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { catalogRequest, netease, NeteaseHttpError, resolveNeteaseUrl, setNeteaseCookie, toNeteaseTrack } from "./netease"

beforeEach(() => vi.stubGlobal("location", new URL("https://music.test")))

afterEach(() => {
  setNeteaseCookie()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test("uses only the active tab's session in a POST body", async () => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>().mockImplementation(async () => Response.json({ code: 200 }))
  vi.stubGlobal("fetch", fetch)
  const storage = { getItem: vi.fn(() => "different-tab-session") }
  vi.stubGlobal("localStorage", storage)
  setNeteaseCookie("MUSIC_U=active-tab-session")
  const data = new URLSearchParams({ ids: "15,17" })

  await netease("/song/detail", { timestamp: 1 }, { method: "POST", body: data })
  const [request] = fetch.mock.calls[0]
  expect(request.url).toBe("https://music.test/api/netease/song/detail?timestamp=1")
  expect(request.method).toBe("POST")
  expect(request.credentials).toBe("omit")
  expect(request.redirect).toBe("error")
  const fields = new URLSearchParams(await request.text())
  expect(fields.get("cookie")).toBe("MUSIC_U=active-tab-session;os=pc;")
  expect(fields.get("ids")).toBe("15,17")
  expect(data.has("cookie")).toBe(false)
  expect(storage.getItem).not.toHaveBeenCalled()

  await netease("/search/hot/detail", { cookie: "" })
  expect(fetch.mock.calls[1][0]).toMatchObject({ method: "GET", body: null, credentials: "omit" })
})

test("preserves multipart payloads and keeps tokens out of the gateway URL", async () => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>().mockImplementation(async () => Response.json({ code: 200 }))
  vi.stubGlobal("fetch", fetch)
  setNeteaseCookie("MUSIC_U=default-token")
  const body = new FormData()
  body.set("songFile", new File(["audio-fixture"], "song.mp3", { type: "audio/mpeg" }))

  const first = netease("/cloud", { cookie: "MUSIC_U=explicit-token;" }, { body, noCookie: true, method: "POST" })
  const second = netease("/cloud", {}, { body, method: "POST" })
  await Promise.all([first, second])

  const [firstRequest] = fetch.mock.calls[0]
  const [secondRequest] = fetch.mock.calls[1]
  expect(firstRequest.url).toBe("https://music.test/api/netease/cloud")
  expect(secondRequest.url).toBe(firstRequest.url)
  const [firstForm, secondForm] = await Promise.all([firstRequest.formData(), secondRequest.formData()])
  expect(firstForm.get("cookie")).toBe("MUSIC_U=explicit-token;")
  expect(secondForm.get("cookie")).toBe("MUSIC_U=default-token;os=pc;")
  expect(firstForm.get("songFile")).toMatchObject({ name: "song.mp3", type: "audio/mpeg" })
  expect(body.has("cookie")).toBe(false)
})

test("honors timeout and caller cancellation and preserves special service codes by default", async () => {
  const timeout = new AbortController()
  const caller = new AbortController()
  const makeTimeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal)
  const fetch = vi.fn<(request: Request) => Promise<Response>>().mockImplementation(async () => Response.json({ code: 801 }))
  vi.stubGlobal("fetch", fetch)

  await expect(netease("/login/qr/check", {}, { signal: caller.signal })).resolves.toEqual({ code: 801 })
  expect(makeTimeout).toHaveBeenCalledWith(15000)
  fetch.mockImplementationOnce((request) => new Promise((_resolve, reject) => {
    expect(request.signal.aborted).toBe(false)
    request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true })
  }))
  const pending = netease("/login/qr/check", {}, { signal: caller.signal })
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  caller.abort()
  await expect(pending).rejects.toMatchObject({ name: "AbortError" })
  expect(fetch.mock.calls[1][0].signal.aborted).toBe(true)
  await expect(catalogRequest("/cloudsearch")).rejects.toMatchObject({ name: "NeteaseHttpError", status: 801 })
  await expect(catalogRequest("/cloudsearch")).rejects.toBeInstanceOf(NeteaseHttpError)
})

test("preserves the gateway status when the error response body cannot be read", async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.error(new Error("response body interrupted"))
    },
  })
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 502 })))

  await expect(netease("/cloudsearch")).rejects.toMatchObject({
    name: "NeteaseHttpError", status: 502, data: null,
  })
})

test.each(["jymaster", "sky", "jyeffect", "vivid", "jysurround"] as const)(
  "requests Hi-Res when AI-enhanced %s is disabled",
  async (level) => {
    const fetch = vi.fn<(request: Request) => Promise<Response>>().mockImplementation(async () =>
      Response.json({ data: [{ url: "https://audio.example.test/song.flac" }] }),
    )
    vi.stubGlobal("fetch", fetch)
    await expect(resolveNeteaseUrl({ id: "9", title: "原版录音", artists: [] }, { level, disableAiAudio: true }))
      .resolves.toBe("https://audio.example.test/song.flac")
    const url = new URL(fetch.mock.calls[0][0].url)
    expect(url.pathname).toBe("/api/netease/song/url/v1")
    expect(url.searchParams.get("level")).toBe("hires")
  },
)

test("keeps supported Dolby available and converts the old spatial preference to vivid", async () => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>()
    .mockImplementationOnce(async () => Response.json({ data: { db: { br: 999000 } } }))
    .mockImplementation(async () => Response.json({ data: [{ url: "https://audio.example.test/song.flac" }] }))
  vi.stubGlobal("fetch", fetch)
  const track = { id: "9", title: "原版录音", artists: [] }
  await resolveNeteaseUrl(track, { level: "dolby", disableAiAudio: true })
  await resolveNeteaseUrl(track, { level: "jysurround" })

  const [check, dolby, vivid] = fetch.mock.calls.map(([request]) => new URL(request.url))
  expect(check.pathname).toBe("/api/netease/song/music/detail")
  expect(dolby.pathname).toBe("/api/netease/song/url")
  expect(dolby.searchParams.get("immerseType")).toBe("c51")
  expect(vivid.searchParams.get("level")).toBe("vivid")
})

test("maps NetEase alternate titles and keeps Dolby quality when AI metadata is excluded", () => {
  expect(toNeteaseTrack({
    id: 9, name: "歌名", alia: ["英文标题", " 英文标题 ", "现场版"], level: "jymaster", db: { br: 999000 },
  })).toMatchObject({
    aliases: ["英文标题", "现场版"], catalogQuality: "jymaster", catalogNonAiQuality: "dolby",
  })
})
