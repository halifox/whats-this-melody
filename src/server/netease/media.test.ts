// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest"
import type { EndpointInput } from "./endpoint"
import { axiosReply, axiosRejection, runEndpoint } from "./route-test-fixtures"
import { neteaseAxios } from "./transport"

const request = vi.spyOn(neteaseAxios, "post")
const signal = expect.any(AbortSignal)
const result = { status: 200, body: { code: 200 } }

function call(path: string, params: EndpointInput["params"] = {}, cookie?: string, clientIp?: string) {
  return runEndpoint(path, params, cookie, clientIp)
}

beforeEach(() => {
  request.mockReset()
  request.mockResolvedValue(axiosReply(result.body))
})

describe("playback", () => {
  it("keeps legacy bitrate requests ordered without hiding upstream errors", async () => {
    request.mockResolvedValueOnce(axiosReply({
      code: 200, data: [{ id: 5, url: null }, { id: 7, url: "https://music.126.net/example" }],
    }))
    const answer = await call("/song/url", { id: "7,5" })
    expect(request).toHaveBeenCalledWith("/api/song/enhance/player/url", {
      ids: '["7","5"]', br: 999000,
    }, expect.objectContaining({ neteaseProtocol: expect.objectContaining({ protocol: "eapi" }), signal }))
    expect(answer.body).toMatchObject({ data: [{ id: 7 }, { id: 5 }] })

    const failure = { status: 403, body: { code: 403, msg: "restricted" } }
    request.mockRejectedValueOnce(axiosRejection(failure.body, failure.status))
    await expect(call("/song/url", { id: "5" })).resolves.toEqual(failure)
  })

  it("requests the Android playback protocol and the selected surround profile", async () => {
    await call("/song/url/v1", { id: "9007199254740993", level: "sky", immerseType: "ste" }, undefined, "203.0.113.10")
    expect(request).toHaveBeenLastCalledWith("/api/song/enhance/player/url/v1", {
      ids: "[9007199254740993]", level: "sky", encodeType: "flac", immerseType: "ste",
    }, expect.objectContaining({ neteaseProtocol: expect.objectContaining({ protocol: "xeapi", clientIp: "203.0.113.10" }), signal }))

    await call("/song/url/v1", { id: "5", level: "vivid" }, "MUSIC_U=fixture; os=pc; appver=1")
    expect(request).toHaveBeenLastCalledWith("/api/song/enhance/player/url/v1", {
      ids: "[5]", level: "vivid", encodeType: "mp3",
    }, expect.objectContaining({ neteaseProtocol: expect.objectContaining({ protocol: "xeapi", cookie: "MUSIC_U=fixture; os=android; appver=9.5.61" }), signal }))

    await call("/song/download/url/v1", { id: "5", level: "vivid" }, "MUSIC_U=fixture")
    expect(request).toHaveBeenLastCalledWith("/api/song/enhance/download/url/v1", {
      id: "5", level: "vivid", immerseType: "c51",
    }, expect.objectContaining({ neteaseProtocol: expect.objectContaining({ protocol: "eapi", cookie: "MUSIC_U=fixture; os=android; appver=9.5.61" }), signal }))
  })
})

describe("media discovery", () => {
  it.each([
    ["/mv/detail", { mvid: "12" }, "/api/v1/mv/detail", { id: "12" }],
    ["/mv/detail/info", { mvid: "12" }, "/api/comment/commentthread/info", { threadid: "R_MV_5_12", composeliked: true }],
    ["/mv/url", { id: "12", r: "720" }, "/api/song/enhance/play/mv/url", { id: "12", r: "720" }],
    ["/video/detail", { id: "ABC" }, "/api/cloudvideo/v1/video/detail", { id: "ABC" }],
    ["/video/detail/info", { vid: "ABC" }, "/api/comment/commentthread/info", { threadid: "R_VI_62_ABC", composeliked: true }],
    ["/video/url", { id: "ABC", resolution: "480" }, "/api/cloudvideo/playurl", { ids: '["ABC"]', resolution: "480" }],
    ["/dj/program", { rid: "12", limit: "50", offset: "50" }, "/api/dj/program/byradio", { radioId: "12", limit: "50", offset: "50", asc: false }],
    ["/dj/program/detail", { id: "13" }, "/api/dj/program/detail", { id: "13" }],
  ] as const)("maps frontend arguments for %s", async (path, params, target, payload) => {
    await expect(call(path, params)).resolves.toEqual(result)
    expect(request).toHaveBeenCalledWith(target, payload, expect.objectContaining({ neteaseProtocol: expect.objectContaining({ protocol: "weapi" }), signal }))
  })
})

describe("comments and personal FM", () => {
  it.each([
    ["1", undefined, 99, 20],
    ["2", undefined, 2, "normalHot#20"],
    ["3", "1700000000000", 3, "1700000000000"],
  ] as const)("uses the upstream comment cursor for sort %s", async (sortType, cursor, upstreamSort, upstreamCursor) => {
    await call("/comment/new", { id: "12", type: "4", pageNo: "2", sortType, cursor })
    expect(request).toHaveBeenCalledWith("/api/v2/resource/comments", {
      threadId: "A_DJ_1_12", pageNo: "2", pageSize: 20, showInner: true, cursor: upstreamCursor, sortType: upstreamSort,
    }, expect.objectContaining({ neteaseProtocol: expect.objectContaining({ protocol: "eapi" }), signal }))
  })

  it("rejects a resource ID that could alter the upstream URL", async () => {
    await expect(call("/comment/hot", { id: "../test", type: "0" })).resolves.toMatchObject({ status: 400 })
    expect(request).not.toHaveBeenCalled()
  })

  it.each([
    ["/hug/comment", { uid: "100", cid: "30", sid: "12" }, "/api/v2/resource/comments/hug/listener", { targetUserId: "100", commentId: "30", threadId: "R_SO_4_12" }],
    ["/resource/like", { type: "6", t: "2", threadId: "A_EV_2_1" }, "/api/resource/unlike", { threadId: "A_EV_2_1" }],
    ["/personal_fm", {}, "/api/v1/radio/get", {}],
    ["/fm_trash", { id: "12" }, "/api/radio/trash/add", { songId: "12", alg: "RT", time: 25 }],
  ] as const)("passes the authenticated upstream response through for %s", async (path, params, target, payload) => {
    const cookie = "MUSIC_U=fixture; __csrf=fixture"
    const accountFixture = { status: 301, body: { code: 301, msg: "需要登录" } }
    request.mockRejectedValueOnce(axiosRejection(accountFixture.body, accountFixture.status))
    await expect(call(path, params, cookie)).resolves.toEqual(accountFixture)
    expect(request).toHaveBeenCalledWith(target, payload, expect.objectContaining({ neteaseProtocol: expect.objectContaining({ cookie }), signal }))
  })
})
