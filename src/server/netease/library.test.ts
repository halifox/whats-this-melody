import { beforeEach, describe, expect, it, vi } from "vitest"
import type { EndpointInput } from "./endpoint"
import { libraryEndpoints } from "./library"
import { requestUpstream } from "./transport"

vi.mock("./transport", () => ({ requestUpstream: vi.fn() }))

const upstream = vi.mocked(requestUpstream)
const success = { status: 200, body: { code: 200 }, cookies: [] }

function run(path: string, params: EndpointInput["params"] = {}) {
  const handler = libraryEndpoints.get(path)
  if (!handler) throw new Error("Missing test endpoint")
  return handler({
    params, files: {}, cookie: "MUSIC_U=fixture; os=pc", signal: new AbortController().signal,
  })
}

beforeEach(() => {
  upstream.mockReset()
  upstream.mockResolvedValue(success)
})

describe("playlist mutations", () => {
  it("escapes batch values and preserves the exact playlist ID and partial response", async () => {
    const name = 'A "quoted" title\\'
    const desc = "First line\nSecond line"
    const result = {
      ...success,
      body: { code: 200, "/api/playlist/desc/update": { code: 403 }, "/api/playlist/update/name": { code: 200 } },
    }
    upstream.mockResolvedValueOnce(result)

    await expect(run("/playlist/update", { id: "9007199254740993", name, desc })).resolves.toEqual(result)
    expect(upstream).toHaveBeenCalledWith("/api/batch", {
      "/api/playlist/desc/update": `{"id":9007199254740993,"desc":${JSON.stringify(desc)}}`,
      "/api/playlist/tags/update": '{"id":9007199254740993,"tags":""}',
      "/api/playlist/update/name": `{"id":9007199254740993,"name":${JSON.stringify(name)}}`,
    }, expect.objectContaining({ cookie: "MUSIC_U=fixture; os=pc", signal: expect.any(AbortSignal) }))
  })

  it("wraps the track result in the legacy service envelope", async () => {
    const body = { code: 200, trackIds: ["3", "4"] }
    upstream.mockResolvedValueOnce({ ...success, body, cookies: ["MUSIC_U=upstream-fixture; HttpOnly"] })
    await expect(run("/playlist/tracks", { pid: "1", op: "add", tracks: "3,4" })).resolves.toEqual({
      status: 200, body: { status: 200, body },
    })
    expect(upstream).toHaveBeenCalledWith("/api/playlist/manipulate/tracks", {
      pid: "1", op: "add", trackIds: '["3","4"]', imme: "true",
    }, expect.any(Object))
  })

  it("repeats the track IDs once for the upstream 512 rejection", async () => {
    upstream.mockResolvedValueOnce({ ...success, status: 512, body: { code: 512 } })
    await expect(run("/playlist/tracks", { pid: "1", op: "del", tracks: "3,4" })).resolves.toEqual(success)
    expect(upstream).toHaveBeenCalledTimes(2)
    expect(upstream).toHaveBeenLastCalledWith("/api/playlist/manipulate/tracks", {
      pid: "1", op: "del", trackIds: '["3","4","3","4"]', imme: "true",
    }, expect.any(Object))
  })

  it("returns other track rejections without attempting another write", async () => {
    const body = { code: 403, msg: "Forbidden" }
    upstream.mockResolvedValueOnce({ ...success, status: 403, body })
    await expect(run("/playlist/tracks", { pid: "1", op: "del", tracks: "3" })).resolves.toEqual({
      status: 200, body,
    })
    expect(upstream).toHaveBeenCalledTimes(1)
  })
})

describe("cloud import", () => {
  it("uses the ID returned by the check and preserves the import failure details", async () => {
    const body = { code: 200, data: { failed: [{ code: -200, msg: "File is already present" }] } }
    upstream
      .mockResolvedValueOnce({ ...success, body: { code: 200, data: [{ songId: 99 }] } })
      .mockResolvedValueOnce({ ...success, body })
    await expect(run("/cloud/import", {
      id: "3", song: "Track", bitrate: "320", md5: "fixture", fileSize: "1000", fileType: "mp3",
    })).resolves.toEqual({ ...success, body })
    expect(upstream).toHaveBeenNthCalledWith(1, "/api/cloud/upload/check/v2", {
      uploadType: 0, songs: '[{"md5":"fixture","songId":"3","bitrate":"320","fileSize":"1000"}]',
    }, expect.any(Object))
    expect(upstream).toHaveBeenNthCalledWith(2, "/api/cloud/user/song/import", {
      uploadType: 0, songs: '[{"songId":99,"bitrate":"320","song":"Track","artist":"未知","album":"未知","fileName":"Track.mp3"}]',
    }, expect.any(Object))
  })

  it("stops before the import write when the check fails", async () => {
    const failure = { ...success, status: 403, body: { code: 403, msg: "Forbidden" } }
    upstream.mockResolvedValueOnce(failure)
    await expect(run("/cloud/import")).resolves.toEqual(failure)
    expect(upstream).toHaveBeenCalledTimes(1)
  })
})

describe("scrobble", () => {
  it("reports startplay and completed play in order with the desktop profile", async () => {
    const startplay = { code: 200, result: "started" }
    const play = { code: 200, result: "played" }
    upstream.mockResolvedValueOnce({ ...success, body: startplay }).mockResolvedValueOnce({ ...success, body: play })
    await expect(run("/scrobble", { id: "3", sourceid: "4", time: "60" })).resolves.toEqual({
      status: 200, body: { code: 200, data: "success", details: { startplay, play } },
    })
    expect(upstream.mock.calls.map(([path, data = {}, options]) => [
      path, JSON.parse(String(data.logs))[0].action, options?.host, options?.cookie,
    ])).toEqual([
      ["/api/feedback/weblog", "startplay", "clientlog", "MUSIC_U=fixture; os=osx"],
      ["/api/feedback/weblog", "play", "clientlog", "MUSIC_U=fixture; os=osx"],
    ])
  })

  it("stops before the second write when startplay fails", async () => {
    const failure = { ...success, status: 401, body: { code: 401 } }
    upstream.mockResolvedValueOnce(failure)
    await expect(run("/scrobble", { id: "3" })).resolves.toEqual(failure)
    expect(upstream).toHaveBeenCalledTimes(1)
  })
})
