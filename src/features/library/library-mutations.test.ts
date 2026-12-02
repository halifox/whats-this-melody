import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { readNeteaseCookie, stubNeteaseFetch } from "../../../tests/support/netease-fetch"

import { decodeEapiRequest } from "../../../tests/support/netease-wire"
import { decodeXeapiRequest } from "../../../tests/support/netease-xeapi"

import { importTrackToCloud } from "./library-mutations"

const track = { id: "3", title: "Track", artists: [], source: "netease" as const }
const md5 = "d41d8cd98f00b204e9800998ecf8427e"
const cookie = "MUSIC_U=fixture;os=pc;"
const fetch = vi.fn<(request: Request) => Promise<Response>>()

beforeEach(() => {
  vi.stubGlobal("location", new URL("https://music.test"))
  stubNeteaseFetch(fetch)
  fetch.mockResolvedValueOnce(Response.json({ code: 200, data: [{ id: 3, br: 320999, size: 1000, type: "mp3", md5 }] }))
})

afterEach(() => {
  fetch.mockReset()
  vi.unstubAllGlobals()
})

test("checks the selected file and imports the returned ID with the same account", async () => {
  fetch.mockResolvedValueOnce(Response.json({ code: 200, data: [{ songId: "9007199254740993" }] }))
  fetch.mockResolvedValueOnce(Response.json({ code: 200, data: { failed: [{ code: -200, msg: "Already present" }] } }))

  await expect(importTrackToCloud(track, cookie)).rejects.toThrow("Already present")
  const [lookup, check, write] = fetch.mock.calls.map(([request]) => request)
  expect(new URL(lookup.url).pathname).toBe("/api/netease-proxy/xeapi/song/enhance/player/url/v1")
  expect(decodeXeapiRequest(new URLSearchParams(await lookup.text())).get("level")).toBe("exhigh")
  expect(new URL(check.url).pathname).toBe("/api/netease-proxy/eapi/cloud/upload/check/v2")
  expect(check.method).toBe("POST")
  expect(readNeteaseCookie(check)).toContain("MUSIC_U=fixture")
  const checkFields = decodeEapiRequest("/eapi/cloud/upload/check/v2", new URLSearchParams(await check.text()))
  expect(JSON.parse(String(checkFields.songs))).toEqual([{ songId: "3", md5, bitrate: "320", fileSize: "1000" }])
  expect(new URL(write.url).pathname).toBe("/api/netease-proxy/eapi/cloud/user/song/import")
  expect(write.method).toBe("POST")
  expect(readNeteaseCookie(write)).toContain("MUSIC_U=fixture")
  const writeFields = decodeEapiRequest("/eapi/cloud/user/song/import", new URLSearchParams(await write.text()))
  expect(JSON.parse(String(writeFields.songs))).toMatchObject([
    { songId: "9007199254740993", bitrate: "320", song: "Track", fileName: "Track.mp3" },
  ])
})

test.each([
  [{ code: 403, msg: "Check rejected" }, 403, "网易云音乐请求失败 (403)"],
  [{ code: 502, msg: "Check failed" }, 200, "Check failed"],
  [{ code: 200, data: {} }, 200, "网易云音乐未返回可导入的歌曲 ID"],
  [{ code: 200, data: [{ songId: "-2" }] }, 200, "网易云音乐未返回可导入的歌曲 ID"],
] as const)("does not import when the check response is %j", async (body, status, message) => {
  fetch.mockResolvedValueOnce(Response.json(body, { status }))

  await expect(importTrackToCloud(track, cookie)).rejects.toThrow(message)
  expect(fetch).toHaveBeenCalledTimes(2)
})
