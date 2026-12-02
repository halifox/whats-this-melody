import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { fetchCloudSongs, fetchHeartbeatTracks, fetchLibraryCollection } from "./library-queries"

beforeEach(() => vi.stubGlobal("location", new URL("https://music.test")))
afterEach(() => vi.unstubAllGlobals())

test("cloud inventory follows the count through multiple pages and keeps catalog song metadata", async () => {
  const offsets: string[] = []
  vi.stubGlobal("fetch", vi.fn(async (input: Request) => {
    const url = new URL(input.url)
    const offset = url.searchParams.get("offset") ?? ""
    offsets.push(offset)
    const cloudSong = (id: number, name: string) => ({
      songId: id, songName: name, simpleSong: { id, name, ar: [{ name: "唱片歌手" }] },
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
    id: "9500", title: "云盘最后一首", artists: [{ name: "唱片歌手" }],
  })
})

test("UID collection requests use the public playlist limit and omit authenticated credentials", async () => {
  let request: URL | undefined
  let credentials: RequestCredentials | undefined
  vi.stubGlobal("localStorage", { getItem: () => "another-account" })
  vi.stubGlobal("fetch", vi.fn(async (input: Request) => {
    request = new URL(input.url)
    credentials = input.credentials
    return Response.json({ code: 200, more: true, playlist: [{ id: 501, name: "公开歌单", creator: { userId: 8 } }] })
  }))

  const collection = await fetchLibraryCollection("playlists", "8", true)
  expect(collection).toMatchObject([{ id: "501", name: "公开歌单", ownerId: "8" }])
  expect(request?.pathname).toBe("/api/netease/user/playlist")
  expect(request?.searchParams.get("limit")).toBe("30")
  expect(request?.searchParams.get("uid")).toBe("8")
  expect(request?.searchParams.get("cookie")).toBeNull()
  expect(credentials).toBe("omit")
})

test("heartbeat recommendations decode the wrapped songs for the requested seed and playlist", async () => {
  const requests: URL[] = []
  vi.stubGlobal("fetch", vi.fn(async (input: Request) => {
    requests.push(new URL(input.url))
    return Response.json({
      code: 200,
      data: [
        { id: 95, songInfo: { id: 95, name: "心动推荐", ar: [{ name: "新乐队" }] } },
      ],
    })
  }))

  const result = await fetchHeartbeatTracks("81", "801")
  expect(requests[0]?.pathname).toBe("/api/netease/playmode/intelligence/list")
  expect(requests[0]?.searchParams.get("id")).toBe("81")
  expect(requests[0]?.searchParams.get("pid")).toBe("801")
  expect(result).toMatchObject([{ id: "95", title: "心动推荐", artists: [{ name: "新乐队" }] }])
})
