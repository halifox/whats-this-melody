import type { InternalAxiosRequestConfig } from "axios"
import { z } from "zod"

import { NeteaseRequestError } from "./request-error"
import type { NeteaseParams, NeteaseRequestInterceptor, NeteaseResponseInterceptor, UpstreamProtocolOptions } from "./routes"
import { hasNeteaseSession } from "./session"

export const playlistTracksPath = "/api/playlist/manipulate/tracks"
export const playlistRetries = new WeakMap<InternalAxiosRequestConfig, {
  data: { op?: string; pid?: string; imme: string; trackIds: string }
  neteaseProtocol: UpstreamProtocolOptions
  signal: InternalAxiosRequestConfig["signal"]
}>()

function pagination({ limit, offset }: NeteaseParams, defaultLimit: number) {
  return { limit: limit || defaultLimit, offset: offset || 0 }
}

function updatePlaylist({ id, desc, tags, name }: NeteaseParams) {
  // Keep numeric IDs exact inside the batch strings and escape user-entered text.
  const playlistId = id && /^(0|[1-9]\d*)$/.test(id) ? id : JSON.stringify(id ?? "")
  return {
    "/api/playlist/desc/update": `{"id":${playlistId},"desc":${JSON.stringify(desc || "")}}`,
    "/api/playlist/tags/update": `{"id":${playlistId},"tags":${JSON.stringify(tags || "")}}`,
    "/api/playlist/update/name": `{"id":${playlistId},"name":${JSON.stringify(name ?? "")}}`,
  }
}

const positiveInteger = z.string().regex(/^[1-9]\d{0,19}$/)
const nonnegativeInteger = z.string().regex(/^(0|[1-9]\d{0,19})$/)
const cloudFileSchema = z.object({
  id: positiveInteger.optional(),
  md5: z.string().regex(/^[a-f\d]{32}$/i),
  bitrate: positiveInteger,
  fileSize: positiveInteger,
})
const cloudCheckSchema = z.object({
  code: z.literal(200),
  data: z.tuple([z.object({
    songId: z.union([z.int().transform(String).pipe(positiveInteger), positiveInteger]),
  })]).rest(z.unknown()).optional().catch(undefined),
})
const cloudImportSchema = z.object({
  songId: positiveInteger,
  bitrate: positiveInteger,
  song: z.string().refine((value) => value.trim().length > 0),
  artist: z.string().optional(),
  album: z.string().optional(),
  fileType: z.string().regex(/^[a-z\d]{1,16}$/i),
})
const scrobbleDetails = { id: positiveInteger, sourceid: nonnegativeInteger }
const scrobbleSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("startplay"), ...scrobbleDetails }),
  z.object({ action: z.literal("play"), ...scrobbleDetails, time: nonnegativeInteger }),
])

function invalidInput(msg: string) {
  return new NeteaseRequestError(400, { code: 400, msg })
}

const changeTracks: NeteaseRequestInterceptor = (config, { op, pid, tracks }) => {
  if (!tracks) throw invalidInput("缺少歌曲 ID")
  const trackIds = tracks.split(",")
  config.url = playlistTracksPath
  const data = { op, pid, imme: "true" }
  config.data = { ...data, trackIds: JSON.stringify(trackIds) }
  playlistRetries.set(config, {
    data: { ...data, trackIds: JSON.stringify([...trackIds, ...trackIds]) },
    neteaseProtocol: config.neteaseProtocol,
    signal: config.signal,
  })
}

const checkCloudSong: NeteaseRequestInterceptor = (config, params) => {
  if (!hasNeteaseSession(config.neteaseProtocol.cookie)) throw new NeteaseRequestError(401, { code: 401, msg: "请先登录网易云音乐" })
  const input = cloudFileSchema.safeParse(params)
  if (!input.success) throw invalidInput("无效的歌曲文件信息")
  const { id, md5, bitrate, fileSize } = input.data
  config.url = "/api/cloud/upload/check/v2"
  config.neteaseProtocol.preserveResourceIds = true
  config.data = {
    uploadType: 0,
    songs: JSON.stringify([{ md5, songId: id ?? -2, bitrate, fileSize }]),
  }
}

const mapCloudCheckResponse: NeteaseResponseInterceptor = (response) => {
  const check = cloudCheckSchema.safeParse(response.data)
  if (!check.success) return

  const songId = check.data.data?.[0].songId
  response.data = songId
    ? { code: 200, data: { songId } }
    : { code: 502, msg: "网易云音乐未返回可导入的歌曲 ID" }
}

const importCloudSong: NeteaseRequestInterceptor = (config, params) => {
  if (!hasNeteaseSession(config.neteaseProtocol.cookie)) throw new NeteaseRequestError(401, { code: 401, msg: "请先登录网易云音乐" })
  const input = cloudImportSchema.safeParse(params)
  if (!input.success) throw invalidInput("无效的云盘导入信息")
  const { songId, bitrate, song, artist, album, fileType } = input.data
  const numericId = Number(songId)
  config.url = "/api/cloud/user/song/import"
  config.data = {
    uploadType: 0,
    songs: JSON.stringify([{
      songId: Number.isSafeInteger(numericId) ? numericId : songId,
      bitrate, song, artist: artist || "未知", album: album || "未知",
      fileName: `${song}.${fileType}`,
    }]),
  }
}

const scrobble: NeteaseRequestInterceptor = (config, params) => {
  const input = scrobbleSchema.safeParse(params)
  if (!input.success) throw invalidInput("无效的播放记录")
  const { action, id, sourceid } = input.data

  const log = { id, type: "song", mainsite: "1", mainsiteWeb: "1", content: `id=${sourceid}` }
  config.url = "/api/feedback/weblog"
  config.data = {
    logs: JSON.stringify([{
      action,
      json: action === "play"
        ? { ...log, download: 0, end: "playend", sourceId: sourceid, time: input.data.time, wifi: 0, source: "list" }
        : log,
    }]),
  }
}

export const libraryInterceptors: Readonly<Record<string, NeteaseRequestInterceptor>> = {
  "/user/playlist": (config, params) => {
    config.url = "/api/user/playlist"
    config.data = { uid: params.uid, ...pagination(params, 30), includeVideo: true }
  },
  "/likelist": (config, { uid }) => {
    config.url = "/api/song/like/get"
    config.data = { uid }
  },
  "/like": (config, { id, like }) => {
    config.url = "/api/radio/like"
    config.data = { alg: "itembased", trackId: id, like: like !== "false", time: "3" }
  },
  "/playlist/create": (config, { name, privacy, type }) => {
    config.url = "/api/playlist/create"
    config.data = { name, privacy: privacy || "0", type: type || "NORMAL" }
  },
  "/playlist/update": (config, params) => {
    config.url = "/api/batch"
    config.data = updatePlaylist(params)
  },
  "/playlist/delete": (config, { id }) => {
    config.url = "/api/playlist/remove"
    config.data = { ids: `[${id}]` }
  },
  "/playlist/privacy": (config, { id }) => {
    config.url = "/api/playlist/update/privacy"
    config.data = { id, privacy: 0 }
  },
  "/playlist/subscribe": (config, { id, t }) => {
    config.url = `/api/playlist/${t === "1" ? "subscribe" : "unsubscribe"}`
    config.data = { id }
  },
  "/playlist/tracks": changeTracks,
  "/song/order/update": (config, { pid, ids }) => {
    config.url = playlistTracksPath
    config.data = { pid, trackIds: ids, op: "update" }
  },
  "/album/sub": (config, { id, t }) => {
    config.url = `/api/album/${t === "1" ? "sub" : "unsub"}`
    config.data = { id }
  },
  "/album/sublist": (config, params) => {
    config.url = "/api/album/sublist"
    config.data = { ...pagination(params, 25), total: true }
  },
  "/artist/sub": (config, { id, t }) => {
    config.url = `/api/artist/${t === "1" ? "sub" : "unsub"}`
    config.data = { artistId: id, artistIds: `[${id}]` }
  },
  "/artist/sublist": (config, params) => {
    config.url = "/api/artist/sublist"
    config.data = { ...pagination(params, 25), total: true }
  },
  "/mv/sub": (config, { mvid, t }) => {
    config.url = `/api/mv/${t === "1" ? "sub" : "unsub"}`
    config.data = { mvId: mvid, mvIds: JSON.stringify([mvid]) }
  },
  "/mv/sublist": (config, params) => {
    config.url = "/api/cloudvideo/allvideo/sublist"
    config.data = { ...pagination(params, 25), total: true }
  },
  "/dj/sub": (config, { rid, t }) => {
    config.url = `/api/djradio/${t === "1" ? "sub" : "unsub"}`
    config.data = { id: rid }
  },
  "/dj/sublist": (config, params) => {
    config.url = "/api/djradio/get/subed"
    config.data = { ...pagination(params, 30), total: true }
  },
  "/recommend/songs": (config, { afresh }) => {
    config.url = "/api/v3/discovery/recommend/songs"
    config.data = { afresh }
  },
  "/recommend/songs/dislike": (config, { id }) => {
    config.url = "/api/v2/discovery/recommend/dislike"
    config.data = { resId: id, resType: 4, sceneType: 1 }
  },
  "/playmode/intelligence/list": (config, { id, pid, sid, count }) => {
    config.url = "/api/playmode/intelligence/list"
    config.data = { songId: id, type: "fromPlayOne", playlistId: pid, startMusicId: sid || id, count: count || 1 }
  },
  "/user/cloud": (config, params) => {
    config.url = "/api/v1/cloud/get"
    config.neteaseProtocol.preserveResourceIds = true
    config.data = pagination(params, 30)
  },
  "/user/cloud/del": (config, { id }) => {
    config.url = "/api/cloud/del"
    config.data = { songIds: [id] }
  },
  "/cloud/import/check": checkCloudSong,
  "/cloud/import": importCloudSong,
  "/cloud/match": (config, { uid, sid, asid }) => {
    config.url = "/api/cloud/user/song/match"
    config.data = { userId: uid, songId: sid, adjustSongId: asid }
  },
  "/scrobble": scrobble,
}

export const libraryResponseInterceptors: Readonly<Record<string, NeteaseResponseInterceptor>> = {
  "/cloud/import/check": mapCloudCheckResponse,
}
