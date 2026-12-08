import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { readNeteaseCookie, stubNeteaseFetch } from "../../../tests/support/netease-fetch"
import { decodeXeapiRequest } from "../../../tests/support/netease-xeapi"
import { setNeteaseCookie } from "@/features/netease/session"
import { fetchCloudSongs, fetchHeartbeatTracks, fetchLibraryCollection, fetchLikedSongs } from "./library-queries"

beforeEach(() => vi.stubGlobal("location", new URL("https://music.test")))
afterEach(() => {
  setNeteaseCookie(null)
  vi.unstubAllGlobals()
})

test("cloud inventory follows the count through multiple pages and keeps catalog song metadata", async () => {
  const offsets: string[] = []
  stubNeteaseFetch(vi.fn(async (input: Request) => {
    const value = decodeXeapiRequest(new URLSearchParams(await input.text())).get("offset")
    const offset = String(value)
    offsets.push(offset)
    const cloudSong = (id: number, name: string) => ({
      songId: id, songName: name, fileSize: "10485760", fileName: `${name}.mp3`, addTime: 1700000000000,
      simpleSong: { id, name, ar: [{ name: "唱片歌手" }] },
    })
    return Response.json({
      code: 200, count: 501, size: 2000, maxSize: 8000,
      data: offset === "0"
        ? Array.from({ length: 500 }, (_, index) => cloudSong(9000 + index, `歌曲 ${index + 1}`))
        : [cloudSong(9500, "云盘最后一首")],
    })
  }))

  const library = await fetchCloudSongs()
  expect(offsets).toEqual(["0", "500"])
  expect(library.tracks.length).toBe(501)
  expect(library).toMatchObject({ count: 501, size: 2000, maxSize: 8000 })
  expect(library.tracks.at(-1)).toMatchObject({
    id: "9500", title: "云盘最后一首", artists: [{ name: "唱片歌手" }], fileName: "云盘最后一首.mp3",
    fileSize: 10485760, createTime: 1700000000000, cloud: true,
  })
})

test("UID collection requests use the public playlist limit and omit authenticated credentials", async () => {
  let request: Request | undefined
  vi.stubGlobal("localStorage", { getItem: () => "another-account" })
  stubNeteaseFetch(vi.fn(async (input: Request) => {
    request = input
    return Response.json({ code: 200, more: true, playlist: [{ id: 501, name: "公开歌单", creator: { userId: 8 } }] })
  }))

  const collection = await fetchLibraryCollection("playlists", "8", true)
  expect(collection).toMatchObject([{ id: "501", name: "公开歌单", ownerId: "8" }])
  expect(request?.url).toBe("https://music.test/api/netease-proxy/xeapi/user/playlist")
  expect(Object.fromEntries(decodeXeapiRequest(new URLSearchParams(await request?.text())))).toMatchObject({ limit: "30", uid: "8" })
  expect(readNeteaseCookie(request)).not.toContain("MUSIC_U=")
  expect(request?.credentials).toBe("omit")
})

test("heartbeat recommendations decode the wrapped songs for the requested seed and playlist", async () => {
  const requests: Request[] = []
  stubNeteaseFetch(vi.fn(async (input: Request) => {
    requests.push(input)
    return Response.json({
      code: 200,
      data: [
        { id: 95, songInfo: { id: 95, name: "心动推荐", ar: [{ name: "新乐队" }] } },
      ],
    })
  }))

  const result = await fetchHeartbeatTracks("81", "801")
  expect(requests[0]?.url).toBe("https://music.test/api/netease-proxy/xeapi/playmode/intelligence/list")
  const fields = decodeXeapiRequest(new URLSearchParams(await requests[0].text()))
  expect(Object.fromEntries(fields)).toMatchObject({ songId: "81", playlistId: "801" })
  expect(result).toMatchObject([{ id: "95", title: "心动推荐", artists: [{ name: "新乐队" }] }])
})

test("liked songs fetch playlist detail once and continue through short public song batches", async () => {
  const requests: string[] = []
  const batches: string[][] = []
  const missing = Array.from({ length: 501 }, (_, index) => ({ id: String(2 + index) }))
  setNeteaseCookie("MUSIC_U=another-account")
  stubNeteaseFetch(vi.fn(async (input: Request) => {
    const url = new URL(input.url)
    requests.push(url.pathname)
    expect(input.credentials).toBe("omit")
    expect(url.searchParams.has("cookie")).toBe(false)
    expect(readNeteaseCookie(input)).not.toContain("MUSIC_U=")

    if (url.pathname.endsWith("/playlist/detail")) {
      expect(input.method).toBe("POST")
      return Response.json({ playlist: {
        id: 501, name: "我喜欢的音乐", trackCount: 503,
        trackIds: [{ id: 1 }, ...missing, { id: "9007199254740993" }],
        tracks: [{ id: 1, name: "已有歌曲" }],
      } })
    }

    expect(url.pathname).toBe("/api/netease-proxy/xeapi/v3/song/detail")
    const params = new URLSearchParams(await input.text())
    expect(params.has("cookie")).toBe(false)
    const ids = readSongIds(params)
    batches.push(ids)
    return Response.json({ songs: ids.filter((id) => id !== "2").reverse().map((id) => ({ id, name: id })) })
  }))

  const tracks = await fetchLikedSongs("501", undefined, true)
  expect(requests).toEqual([
    "/api/netease-proxy/xeapi/v6/playlist/detail",
    "/api/netease-proxy/xeapi/v3/song/detail",
    "/api/netease-proxy/xeapi/v3/song/detail",
  ])
  expect(batches.map((ids) => ids.length)).toEqual([500, 2])
  expect(batches[1]).toEqual(["502", "9007199254740993"])
  expect(tracks.map(({ id }) => id)).toEqual(["1", ...missing.slice(1).map(({ id }) => id), "9007199254740993"])
  expect(tracks.every(({ playlistId }) => playlistId === "501")).toBe(true)
})

test("liked song batches keep the original account cookie after an account switch", async () => {
  setNeteaseCookie("MUSIC_U=first-account")
  const cookies: string[] = []
  stubNeteaseFetch(vi.fn(async (input: Request) => {
    const url = new URL(input.url)
    expect(input.method).toBe("POST")
    expect(url.searchParams.has("cookie")).toBe(false)
    const form = new URLSearchParams(await input.text())
    cookies.push(readNeteaseCookie(input))

    if (url.pathname.endsWith("/playlist/detail")) {
      setNeteaseCookie("MUSIC_U=second-account")
      const trackIds = Array.from({ length: 501 }, (_, index) => ({ id: index + 1 }))
      return Response.json({ playlist: { id: 501, name: "我喜欢的音乐", trackIds } })
    }

    const ids = readSongIds(form)
    return Response.json({ songs: ids.map((id) => ({ id, name: id })) })
  }))

  const tracks = await fetchLikedSongs("501")
  expect(tracks).toHaveLength(501)
  expect(cookies).toEqual(Array(3).fill(expect.stringContaining("MUSIC_U=first-account")))
  expect(cookies).not.toContainEqual(expect.stringContaining("MUSIC_U=second-account"))
})

test("liked songs keep embedded tracks when the response omits track IDs", async () => {
  setNeteaseCookie("MUSIC_U=account")
  const fetch = vi.fn(async (input: Request) => {
    expect(input.method).toBe("POST")
    expect(readNeteaseCookie(input)).toContain("MUSIC_U=account")
    return Response.json({ playlist: { id: 501, name: "我喜欢的音乐", trackCount: 5, tracks: [{ id: 3, name: "已有歌曲" }] } })
  })
  stubNeteaseFetch(fetch)

  await expect(fetchLikedSongs("501")).resolves.toMatchObject([{ id: "3", title: "已有歌曲", playlistId: "501" }])
  expect(fetch).toHaveBeenCalledTimes(1)
})

test("liked songs preserve known order when the playlist contains only some track IDs", async () => {
  const fetch = vi.fn(async () => Response.json({ playlist: {
    id: 501, name: "我喜欢的音乐", trackCount: 3,
    trackIds: [{ id: 3 }, { id: 2 }],
    tracks: [{ id: 1, name: "第一首" }, { id: 2, name: "第二首" }, { id: 3, name: "第三首" }],
  } }))
  stubNeteaseFetch(fetch)

  const tracks = await fetchLikedSongs("501")
  expect(tracks.map(({ id }) => id)).toEqual(["3", "2", "1"])
  expect(fetch).toHaveBeenCalledTimes(1)
})

test("liked songs cancel hydration without starting another batch", async () => {
  const controller = new AbortController()
  const abortReason = new DOMException("Cancelled playlist read", "AbortError")
  const fetch = vi.fn(async (input: Request) => {
    const url = new URL(input.url)
    if (url.pathname.endsWith("/playlist/detail")) {
      return Response.json({ playlist: {
        id: 501, name: "我喜欢的音乐",
        trackIds: Array.from({ length: 501 }, (_, index) => ({ id: index + 1 })),
      } })
    }
    controller.abort(abortReason)
    expect(input.signal.aborted).toBe(true)
    return Response.json({ songs: [] })
  })
  stubNeteaseFetch(fetch)

  await expect(fetchLikedSongs("501", controller.signal)).rejects.toBe(abortReason)
  expect(fetch).toHaveBeenCalledTimes(2)
})

function readSongIds(form: URLSearchParams) {
  const c = decodeXeapiRequest(form).get("c")
  return Array.from(String(c).matchAll(/"id":(\d+)/g), (match) => match[1])
}
