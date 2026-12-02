import { beforeEach, describe, expect, it, vi } from "vitest"
import type { EndpointInput } from "./endpoint"
import { axiosReply, axiosRejection, runEndpoint } from "./route-test-fixtures"
import { neteaseAxios } from "./transport"

const upstream = vi.spyOn(neteaseAxios, "post")
const success = { status: 200, body: { code: 200 } }

function run(path: string, params: EndpointInput["params"] = {}) {
  return runEndpoint(path, params, "MUSIC_U=fixture; os=pc")
}

beforeEach(() => {
  upstream.mockReset()
  upstream.mockResolvedValue(axiosReply(success.body))
})

describe("playlist mutations", () => {
  it("escapes batch values and preserves the exact playlist ID and partial response", async () => {
    const name = 'A "quoted" title\\'
    const desc = "First line\nSecond line"
    const result = {
      ...success,
      body: { code: 200, "/api/playlist/desc/update": { code: 403 }, "/api/playlist/update/name": { code: 200 } },
    }
    upstream.mockResolvedValueOnce(axiosReply(result.body))

    await expect(run("/playlist/update", { id: "9007199254740993", name, desc })).resolves.toEqual(result)
    expect(upstream).toHaveBeenCalledWith("/api/batch", {
      "/api/playlist/desc/update": `{"id":9007199254740993,"desc":${JSON.stringify(desc)}}`,
      "/api/playlist/tags/update": '{"id":9007199254740993,"tags":""}',
      "/api/playlist/update/name": `{"id":9007199254740993,"name":${JSON.stringify(name)}}`,
    }, expect.objectContaining({ neteaseProtocol: { protocol: "eapi", cookie: "MUSIC_U=fixture; os=pc", clientIp: undefined }, signal: expect.any(AbortSignal) }))
  })

  it("wraps the track result in the legacy service envelope", async () => {
    const body = { code: 200, trackIds: ["3", "4"] }
    upstream.mockResolvedValueOnce(axiosReply(body, 200, ["MUSIC_U=upstream-fixture; HttpOnly"]))
    await expect(run("/playlist/tracks", { pid: "1", op: "add", tracks: "3,4" })).resolves.toEqual({
      status: 200, body: { status: 200, body },
    })
    expect(upstream).toHaveBeenCalledWith("/api/playlist/manipulate/tracks", {
      pid: "1", op: "add", trackIds: '["3","4"]', imme: "true",
    }, expect.any(Object))
  })

  it("repeats the track IDs once for the upstream 512 rejection", async () => {
    upstream.mockRejectedValueOnce(axiosRejection({ code: 512 }, 512))
    await expect(run("/playlist/tracks", { pid: "1", op: "del", tracks: "3,4" })).resolves.toEqual(success)
    expect(upstream).toHaveBeenCalledTimes(2)
    expect(upstream).toHaveBeenLastCalledWith("/api/playlist/manipulate/tracks", {
      pid: "1", op: "del", trackIds: '["3","4","3","4"]', imme: "true",
    }, expect.any(Object))
  })

  it("passes through a rejected retry after two track writes", async () => {
    const body = { code: 512, msg: "Track write failed" }
    upstream.mockRejectedValue(axiosRejection(body, 512))

    await expect(run("/playlist/tracks", { pid: "1", op: "add", tracks: "3" })).resolves.toEqual({
      status: 512, body,
    })
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it("returns other track rejections without attempting another write", async () => {
    const body = { code: 403, msg: "Forbidden" }
    upstream.mockRejectedValueOnce(axiosRejection(body, 403))
    await expect(run("/playlist/tracks", { pid: "1", op: "del", tracks: "3" })).resolves.toEqual({
      status: 200, body,
    })
    expect(upstream).toHaveBeenCalledTimes(1)
  })
})

describe("cloud import", () => {
  const md5 = "d41d8cd98f00b204e9800998ecf8427e"
  const checkInput = { id: "3", bitrate: "320", md5, fileSize: "1000" }
  const importInput = { songId: "99", song: "Track", bitrate: "320", fileType: "mp3" }

  it("checks the file once and returns the upstream song ID", async () => {
    upstream.mockResolvedValueOnce(axiosReply({ code: 200, data: [{ songId: 99 }] }))
    await expect(run("/cloud/import/check", checkInput)).resolves.toEqual({
      status: 200, body: { code: 200, data: { songId: "99" } },
    })
    expect(upstream).toHaveBeenCalledExactlyOnceWith("/api/cloud/upload/check/v2", {
      uploadType: 0, songs: JSON.stringify([{ md5, songId: "3", bitrate: "320", fileSize: "1000" }]),
    }, expect.any(Object))
  })

  it("imports the supplied song ID once and preserves the import failure details", async () => {
    const body = { code: 200, data: { failed: [{ code: -200, msg: "File is already present" }] } }
    upstream.mockResolvedValueOnce(axiosReply(body))
    await expect(run("/cloud/import", importInput)).resolves.toEqual({ ...success, body })
    expect(upstream).toHaveBeenCalledExactlyOnceWith("/api/cloud/user/song/import", {
      uploadType: 0, songs: '[{"songId":99,"bitrate":"320","song":"Track","artist":"未知","album":"未知","fileName":"Track.mp3"}]',
    }, expect.any(Object))
  })

  it("preserves HTTP rejections and service errors on the check", async () => {
    const failure = { status: 403, body: { code: 403, msg: "Forbidden" } }
    const body = { code: 502, msg: "Cloud check failed" }
    upstream.mockRejectedValueOnce(axiosRejection(failure.body, failure.status)).mockResolvedValueOnce(axiosReply(body))

    await expect(run("/cloud/import/check", checkInput)).resolves.toEqual(failure)
    await expect(run("/cloud/import/check", checkInput)).resolves.toEqual({ status: 200, body })
    expect(upstream.mock.calls.map(([path]) => path)).toEqual(Array(2).fill("/api/cloud/upload/check/v2"))
  })

  it("rejects both cloud writes without an account cookie before forwarding", async () => {
    for (const cookie of [undefined, "MUSIC_A=guest", "MUSIC_U=%20", "MUSIC_U=fixture; MUSIC_U="]) {
      await expect(runEndpoint("/cloud/import/check", checkInput, cookie)).resolves.toMatchObject({ status: 401 })
      await expect(runEndpoint("/cloud/import", importInput, cookie)).resolves.toMatchObject({ status: 401 })
    }
    expect(upstream).not.toHaveBeenCalled()
  })

  it("preserves encoded account cookies and exact song IDs", async () => {
    const cookie = "MUSIC_U=fixture%3Bsession; os=pc"
    const songId = "9007199254740993"
    upstream.mockResolvedValueOnce(axiosReply({ code: 200, data: [{ songId }] }))
    await expect(runEndpoint("/cloud/import/check", checkInput, cookie)).resolves.toEqual({
      status: 200, body: { code: 200, data: { songId } },
    })
    expect(upstream).toHaveBeenCalledExactlyOnceWith("/api/cloud/upload/check/v2", expect.any(Object), expect.objectContaining({
      neteaseProtocol: expect.objectContaining({ cookie, preserveResourceIds: true }),
    }))
  })

  it("reports missing song IDs and rejects invalid inputs before forwarding", async () => {
    await expect(run("/cloud/import/check", checkInput)).resolves.toEqual({
      status: 200, body: { code: 502, msg: "网易云音乐未返回可导入的歌曲 ID" },
    })
    await expect(run("/cloud/import/check", { ...checkInput, md5: "invalid" })).resolves.toMatchObject({ status: 400 })
    await expect(run("/cloud/import", { ...importInput, songId: "invalid" })).resolves.toMatchObject({ status: 400 })
    await expect(run("/cloud/import", { ...importInput, fileType: "../mp3" })).resolves.toMatchObject({ status: 400 })
    expect(upstream).toHaveBeenCalledTimes(1)
  })
})

describe("scrobble", () => {
  const log = { id: "3", type: "song", mainsite: "1", mainsiteWeb: "1", content: "id=4" }
  const startplay = { action: "startplay", json: log }
  const play = { action: "play", json: { ...log, download: 0, end: "playend", sourceId: "4", time: "60", wifi: 0, source: "list" } }

  it.each([startplay, play])("reports only $action using the desktop profile", async (entry) => {
    await expect(run("/scrobble", { action: entry.action, id: "3", sourceid: "4", time: "60" })).resolves.toEqual(success)
    expect(upstream).toHaveBeenCalledExactlyOnceWith("/api/feedback/weblog", {
      logs: JSON.stringify([entry]),
    }, expect.objectContaining({
      neteaseProtocol: expect.objectContaining({ protocol: "eapi", host: "clientlog", cookie: "MUSIC_U=fixture; os=osx" }),
    }))
  })

  it("rejects unsupported actions and invalid log fields before forwarding", async () => {
    await expect(run("/scrobble", { action: "other", id: "3", sourceid: "4" })).resolves.toMatchObject({ status: 400 })
    await expect(run("/scrobble", { action: "play", id: "3", sourceid: "4", time: "-1" })).resolves.toMatchObject({ status: 400 })
    await expect(run("/scrobble", { action: "startplay", id: "3", sourceid: "4&other=1" })).resolves.toMatchObject({ status: 400 })
    expect(upstream).not.toHaveBeenCalled()
  })
})
