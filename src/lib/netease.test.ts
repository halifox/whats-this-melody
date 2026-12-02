import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { neteaseAxios as axios } from "./browser-http"
import { NeteaseHttpError, resolveNeteaseUrl, setNeteaseCookie, toNeteaseTrack } from "./netease"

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

  await axios.post("/song/detail", data, { params: { timestamp: 1 } })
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

  await axios.get("/search/hot/detail", { params: { cookie: "" } })
  expect(fetch.mock.calls[1][0]).toMatchObject({ method: "GET", body: null, credentials: "omit" })
})

test("keeps array parameters comma-separated and promotes authenticated reads to POST", async () => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => Response.json({ code: 200 }))
  vi.stubGlobal("fetch", fetch)
  setNeteaseCookie("MUSIC_U=active-tab-session")

  await axios.get("/song/detail", { params: { ids: [15, 17] } })

  const [request] = fetch.mock.calls[0]
  expect(new URL(request.url).searchParams.get("ids")).toBe("15,17")
  expect(request.method).toBe("POST")
  expect(new URLSearchParams(await request.text()).get("cookie")).toBe("MUSIC_U=active-tab-session;os=pc;")
})

test("preserves repeated URLSearchParams while moving an explicit cookie to the form", async () => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => Response.json({ code: 200 }))
  vi.stubGlobal("fetch", fetch)
  const params = new URLSearchParams([["id", "1"], ["id", "2"], ["cookie", "MUSIC_U=explicit;"]])

  await axios.get("/song/detail", { params })

  const [request] = fetch.mock.calls[0]
  const query = new URL(request.url).searchParams
  expect(query.getAll("id")).toEqual(["1", "2"])
  expect(query.has("cookie")).toBe(false)
  expect(new URLSearchParams(await request.text()).get("cookie")).toBe("MUSIC_U=explicit;")
  expect(params.get("cookie")).toBe("MUSIC_U=explicit;")
})

test("preserves multipart payloads and keeps tokens out of the gateway URL", async () => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>().mockImplementation(async () => Response.json({ code: 200 }))
  vi.stubGlobal("fetch", fetch)
  setNeteaseCookie("MUSIC_U=default-token")
  const body = new FormData()
  body.set("songFile", new File(["audio-fixture"], "song.mp3", { type: "audio/mpeg" }))

  const first = axios.post("/cloud", body, { params: { cookie: "MUSIC_U=explicit-token;" }, netease: { noCookie: true } })
  const second = axios.post("/cloud", body)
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

  await expect(axios.get("/login/qr/check", { signal: caller.signal })).resolves.toMatchObject({ data: { code: 801 } })
  expect(makeTimeout).toHaveBeenCalledWith(15000)
  fetch.mockImplementationOnce((request) => new Promise((_resolve, reject) => {
    expect(request.signal.aborted).toBe(false)
    request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true })
  }))
  const pending = axios.get("/login/qr/check", { signal: caller.signal })
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  caller.abort()
  await expect(pending).rejects.toMatchObject({ name: "AbortError" })
  expect(fetch.mock.calls[1][0].signal.aborted).toBe(true)
  await expect(axios.get("/cloudsearch", { netease: { checkCode: "catalog" } })).rejects.toMatchObject({ name: "NeteaseHttpError", status: 801 })
  await expect(axios.get("/cloudsearch", { netease: { checkCode: "catalog" } })).rejects.toBeInstanceOf(NeteaseHttpError)
})

test("rejects library errors using the nested service message", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: 200, body: { code: 501, msg: "账号操作失败" } })))

  await expect(axios.get("/playlist/detail", { netease: { checkCode: "library" } }))
    .rejects.toThrow("账号操作失败")
})

test("rejects a null library payload", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(null)))

  await expect(axios.post("/playlist/create", undefined, { netease: { checkCode: "library" } }))
    .rejects.toThrow("网易云音乐未返回有效的响应")
})

test("preserves the gateway status when the error response body cannot be read", async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.error(new Error("response body interrupted"))
    },
  })
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 502 })))

  await expect(axios.get("/cloudsearch")).rejects.toMatchObject({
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
    .mockImplementationOnce(async () => Response.json({ data: [
      { id: 10, url: "https://audio.example.test/different-song.flac" },
      { id: 9, url: "https://audio.example.test/song.flac" },
    ] }))
    .mockImplementationOnce(async () => Response.json({ data: [{ url: "https://audio.example.test/song.flac" }] }))
  vi.stubGlobal("fetch", fetch)
  const track = { id: "9", title: "原版录音", artists: [] }
  await expect(resolveNeteaseUrl(track, { level: "dolby", disableAiAudio: true }))
    .resolves.toBe("https://audio.example.test/song.flac")
  await expect(resolveNeteaseUrl(track, { level: "jysurround" }))
    .resolves.toBe("https://audio.example.test/song.flac")

  const [check, dolby, vivid] = fetch.mock.calls.map(([request]) => new URL(request.url))
  expect(check.pathname).toBe("/api/netease/song/music/detail")
  expect(dolby.pathname).toBe("/api/netease/song/url")
  expect(dolby.searchParams.get("immerseType")).toBe("c51")
  expect(vivid.searchParams.get("level")).toBe("vivid")
})

test("rejects a sole playback URL for a different song", async () => {
  vi.stubGlobal("fetch", vi.fn(async () =>
    Response.json({ data: [{ id: 10, url: "https://audio.example.test/different-song.flac" }] }),
  ))

  await expect(resolveNeteaseUrl({ id: "9", title: "原版录音", artists: [] }))
    .rejects.toThrow("这首歌暂无可用的播放地址")
})

test("maps NetEase alternate titles and keeps Dolby quality when AI metadata is excluded", () => {
  expect(toNeteaseTrack({
    id: 9, name: "歌名", alia: ["英文标题", " 英文标题 ", "现场版"], level: "jymaster", db: { br: 999000 },
  })).toMatchObject({
    aliases: ["英文标题", "现场版"], catalogQuality: "jymaster", catalogNonAiQuality: "dolby",
  })
})
