import { createCipheriv } from "node:crypto"
import { gzipSync } from "node:zlib"
import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { readNeteaseCookie, stubNeteaseFetch } from "../../../tests/support/netease-fetch"
import { decodeXeapiRequest } from "../../../tests/support/netease-xeapi"

import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { resolveNeteaseUrl, toNeteaseTrack } from "./tracks"
import { getNeteaseCookie, NeteaseHttpError, setNeteaseCookie } from "./session"

beforeEach(() => vi.stubGlobal("location", new URL("https://music.test")))

afterEach(() => {
  setNeteaseCookie()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test("uses only the active tab's session and encrypts the request body", async () => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => Response.json({ code: 200 }))
  stubNeteaseFetch(fetch)
  const storage = { getItem: vi.fn(() => "different-tab-session") }
  vi.stubGlobal("localStorage", storage)
  setNeteaseCookie("MUSIC_U=active-tab-session")
  expect(getNeteaseCookie()).toBe("MUSIC_U=active-tab-session;")
  const data = new URLSearchParams({ ids: "15,17" })

  await axios.post("/song/detail", data, { params: { timestamp: 1 } })
  const [request] = fetch.mock.calls[0]
  expect(request.url).toBe("https://music.test/api/netease-proxy/xeapi/v3/song/detail")
  expect(request.method).toBe("POST")
  expect(request.credentials).toBe("omit")
  expect(request.headers.get("x-os")).toBe("android")
  const deviceId = request.headers.get("x-deviceid")
  expect(deviceId).toMatch(/^[0-9a-f]{52}$/i)
  expect(request.headers.has("cookie")).toBe(false)
  expect(readNeteaseCookie(request)).toContain("MUSIC_U=active-tab-session")
  expect(readNeteaseCookie(request)).not.toContain("different-tab-session")
  const form = new URLSearchParams(await request.text())
  expect([...form.keys()].sort()).toEqual(["B", "R", "S"])
  expect(decodeXeapiRequest(form).get("c")).toBe('[{"id":15},{"id":17}]')
  expect(data.has("cookie")).toBe(false)
  expect(storage.getItem).not.toHaveBeenCalled()

  await axios.get("/search/hot/detail", { params: { cookie: "" } })
  const [publicRequest] = fetch.mock.calls[1]
  expect(publicRequest).toMatchObject({ method: "POST", credentials: "omit" })
  expect(publicRequest.headers.get("x-deviceid")).toBe(deviceId)
  expect(readNeteaseCookie(publicRequest)).toContain("MUSIC_A=guest-fixture")
  expect(readNeteaseCookie(publicRequest)).not.toContain("MUSIC_U=")
})

test("keeps array parameters comma-separated before encryption", async () => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => Response.json({ code: 200 }))
  stubNeteaseFetch(fetch)
  setNeteaseCookie("MUSIC_U=active-tab-session")

  await axios.get("/song/detail", { params: { ids: [15, 17] } })

  const [request] = fetch.mock.calls[0]
  expect(request.url).toBe("https://music.test/api/netease-proxy/xeapi/v3/song/detail")
  expect(request.method).toBe("POST")
  expect(readNeteaseCookie(request)).toContain("MUSIC_U=active-tab-session")
  expect(decodeXeapiRequest(new URLSearchParams(await request.text())).get("c"))
    .toBe('[{"id":15},{"id":17}]')
})

test("reads URLSearchParams without mutating the caller's fields", async () => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => Response.json({ code: 200 }))
  stubNeteaseFetch(fetch)
  const params = new URLSearchParams([["id", "1"], ["id", "2"], ["cookie", "MUSIC_U=explicit;"]])

  await axios.get("/playlist/detail", { params })

  const [request] = fetch.mock.calls[0]
  expect(new URL(request.url).search).toBe("")
  expect(readNeteaseCookie(request)).toContain("MUSIC_U=explicit")
  expect(decodeXeapiRequest(new URLSearchParams(await request.text())).get("id")).toBe("2")
  expect(params.getAll("id")).toEqual(["1", "2"])
  expect(params.get("cookie")).toBe("MUSIC_U=explicit;")
})

test("reads logical form fields and isolates concurrent account credentials", async () => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => Response.json({ code: 200 }))
  stubNeteaseFetch(fetch)
  setNeteaseCookie("MUSIC_U=default-token")
  const body = new FormData()
  body.set("ids", "15,17")

  const first = axios.post("/song/detail", body, { params: { cookie: "MUSIC_U=explicit-token;" }, netease: { noCookie: true } })
  const second = axios.post("/song/detail", body)
  await Promise.all([first, second])

  const requests = fetch.mock.calls.map(([request]) => request)
  expect(requests.map(({ url }) => url)).toEqual(Array(2).fill("https://music.test/api/netease-proxy/xeapi/v3/song/detail"))
  expect(requests.map(readNeteaseCookie)).toEqual(expect.arrayContaining([
    expect.stringContaining("MUSIC_U=explicit-token"), expect.stringContaining("MUSIC_U=default-token"),
  ]))
  for (const request of requests) {
    const fields = decodeXeapiRequest(new URLSearchParams(await request.text()))
    expect(fields.get("c")).toBe('[{"id":15},{"id":17}]')
  }
  expect(body.has("cookie")).toBe(false)
})

test("honors timeout and caller cancellation and preserves special service codes by default", async () => {
  const timeout = new AbortController()
  const caller = new AbortController()
  const makeTimeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal)
  const fetch = vi.fn<(request: Request) => Promise<Response>>().mockImplementation(async () => Response.json({ code: 801 }))
  stubNeteaseFetch(fetch)

  await expect(axios.get("/login/qr/check", { signal: caller.signal })).resolves.toMatchObject({ data: { code: 801 } })
  expect(makeTimeout).toHaveBeenCalledWith(15000)
  const [initial] = fetch.mock.calls[0]
  const fields = decodeXeapiRequest(new URLSearchParams(await initial.text()))
  expect(Object.fromEntries(fields)).toEqual({ type: "3" })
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
  stubNeteaseFetch(vi.fn(async () => Response.json({ code: 200, body: { code: 501, msg: "账号操作失败" } })))

  await expect(axios.get("/playlist/detail", { params: { id: "9" }, netease: { checkCode: "library" } }))
    .rejects.toThrow("账号操作失败")
})

test("rejects a null library payload", async () => {
  stubNeteaseFetch(vi.fn(async () => Response.json(null)))

  await expect(axios.post("/playlist/create", undefined, { netease: { checkCode: "library" } }))
    .rejects.toThrow("网易云音乐未返回有效的响应")
})

test("preserves marked relay status when the error response body cannot be read", async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.error(new Error("response body interrupted"))
    },
  })
  stubNeteaseFetch(() => new Response(body, { status: 503, headers: { "X-Netease-Proxy-Error": "1" } }))

  await expect(axios.get("/cloudsearch")).rejects.toMatchObject({
    name: "NeteaseHttpError", status: 503, data: null,
  })
})

test("decodes a gzip-compressed XEAPI response while retaining oversized resource IDs", async () => {
  const contents = gzipSync('{"code":"200","songs":[{"id":9007199254740993,"name":"原版录音"}]}')
  const cipher = createCipheriv("aes-128-ecb", "e82ckenh8dichen8", null)
  const encrypted = Buffer.concat([cipher.update(contents), cipher.final()])
  stubNeteaseFetch(() => new Response(encrypted, {
    headers: { "Content-Type": "application/octet-stream" },
  }))

  await expect(axios.get("/song/detail", { params: { ids: "9007199254740993" } })).resolves.toMatchObject({
    status: 200,
    data: { code: 200, songs: [{ id: "9007199254740993", name: "原版录音" }] },
  })
})

test.each(["jymaster", "sky", "jyeffect", "vivid", "jysurround"] as const)(
  "requests Hi-Res when AI-enhanced %s is disabled",
  async (level) => {
    const fetch = vi.fn<(request: Request) => Promise<Response>>().mockImplementation(async () =>
      Response.json({ data: [{ url: "https://audio.example.test/song.flac" }] }),
    )
    stubNeteaseFetch(fetch)
    await expect(resolveNeteaseUrl({ id: "9", title: "原版录音", artists: [] }, { level, disableAiAudio: true }))
      .resolves.toBe("https://audio.example.test/song.flac")
    const [request] = fetch.mock.calls[0]
    expect(new URL(request.url).pathname).toBe("/api/netease-proxy/xeapi/song/enhance/player/url/v1")
    expect(decodeXeapiRequest(new URLSearchParams(await request.text())).get("level")).toBe("hires")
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
  stubNeteaseFetch(fetch)
  const track = { id: "9", title: "原版录音", artists: [] }
  await expect(resolveNeteaseUrl(track, { level: "dolby", disableAiAudio: true }))
    .resolves.toBe("https://audio.example.test/song.flac")
  await expect(resolveNeteaseUrl(track, { level: "jysurround" }))
    .resolves.toBe("https://audio.example.test/song.flac")

  const [check, dolby, vivid] = fetch.mock.calls.map(([request]) => request)
  expect(new URL(check.url).pathname).toBe("/api/netease-proxy/xeapi/song/music/detail/get")
  expect(new URL(dolby.url).pathname).toBe("/api/netease-proxy/xeapi/song/enhance/player/url")
  expect(Object.fromEntries(decodeXeapiRequest(new URLSearchParams(await dolby.text())))).toMatchObject({ br: "999000" })
  expect(decodeXeapiRequest(new URLSearchParams(await vivid.text())).get("level")).toBe("vivid")
})

test("rejects a sole playback URL for a different song", async () => {
  stubNeteaseFetch(vi.fn(async () =>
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

test.each([400, 502])("preserves relay error HTTP %s while normalizing the same code from upstream", async (status) => {
  const body = { code: status, message: "relay failed" }
  const fetch = vi.fn<(request: Request) => Promise<Response>>()
    .mockResolvedValueOnce(Response.json(body, { status, headers: { "X-Netease-Proxy-Error": "1" } }))
    .mockResolvedValueOnce(Response.json(body, { status }))
  stubNeteaseFetch(fetch)

  await expect(axios.get("/cloudsearch")).rejects.toMatchObject({ name: "NeteaseHttpError", status, data: body })
  await expect(axios.get("/cloudsearch")).resolves.toMatchObject({ status: 200, data: body })
})

test("reports an unmarked provider 403 with an HTML body as a gateway failure", async () => {
  const denied = { code: 403, message: "Session rejected" }
  const fetch = vi.fn<(request: Request) => Promise<Response>>()
    .mockResolvedValueOnce(new Response("<html>Access denied</html>", {
      status: 403, headers: { "Content-Type": "text/html" },
    }))
    .mockResolvedValueOnce(Response.json(denied, { status: 403 }))
  stubNeteaseFetch(fetch)

  const requestStatus = () => axios.get("/login/status", { params: { cookie: "MUSIC_U=fixture" } })
  await expect(requestStatus()).rejects.toMatchObject({ name: "NeteaseHttpError", status: 502 })
  await expect(requestStatus()).rejects.toMatchObject({ name: "NeteaseHttpError", status: 403, data: denied })
})

const writePlaylistTracks = () => axios.post("/playlist/tracks", new URLSearchParams({
  pid: "1", op: "add", tracks: "3,4", cookie: "MUSIC_U=fixture",
}))

test("wraps the first successful playlist write and sends its track IDs once", async () => {
  const data = { code: 200, trackIds: ["3", "4"] }
  const fetch = vi.fn<(request: Request) => Promise<Response>>().mockResolvedValueOnce(Response.json(data))
  stubNeteaseFetch(fetch)

  await expect(writePlaylistTracks()).resolves.toMatchObject({ status: 200, data: { status: 200, body: data } })
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(await readPlaylistWrite(fetch.mock.calls[0][0])).toMatchObject({ pid: "1", op: "add", trackIds: '["3","4"]' })
})

test.each([200, 512])("retries a 512 playlist rejection once with duplicate IDs and preserves result %s", async (code) => {
  const data = { code, msg: "Track write result" }
  const fetch = vi.fn<(request: Request) => Promise<Response>>()
    .mockResolvedValueOnce(Response.json({ code: 512 }, { status: 512 }))
    .mockResolvedValueOnce(Response.json(data, { status: code }))
  stubNeteaseFetch(fetch)

  const write = writePlaylistTracks()
  if (code === 200) await expect(write).resolves.toMatchObject({ status: 200, data })
  else await expect(write).rejects.toMatchObject({ name: "NeteaseHttpError", status: code, data })
  expect(fetch).toHaveBeenCalledTimes(2)
  const writes = await Promise.all(fetch.mock.calls.map(([request]) => readPlaylistWrite(request)))
  expect(writes.map(({ trackIds }) => trackIds)).toEqual(['["3","4"]', '["3","4","3","4"]'])
  expect(fetch.mock.calls.map(([request]) => readNeteaseCookie(request))).toEqual([
    expect.stringContaining("MUSIC_U=fixture"), expect.stringContaining("MUSIC_U=fixture"),
  ])
})

test("returns other playlist write rejections without retrying", async () => {
  const data = { code: 403, msg: "Forbidden" }
  const fetch = vi.fn<(request: Request) => Promise<Response>>().mockResolvedValueOnce(Response.json(data, { status: 403 }))
  stubNeteaseFetch(fetch)

  await expect(writePlaylistTracks()).resolves.toMatchObject({ status: 200, data })
  expect(fetch).toHaveBeenCalledTimes(1)
})

async function readPlaylistWrite(request: Request) {
  expect(new URL(request.url).pathname).toBe("/api/netease-proxy/xeapi/playlist/manipulate/tracks")
  return Object.fromEntries(decodeXeapiRequest(new URLSearchParams(await request.text())))
}
