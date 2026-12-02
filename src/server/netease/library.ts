import { isAxiosError, type AxiosRequestConfig } from "axios"

import { NeteaseRequestError } from "./request-error"
import type { NeteaseParams, NeteaseRequestInterceptor, NeteaseResponseInterceptor } from "./routes"
import { hasNeteaseSession, neteaseAxios as axios } from "./transport"

const trackPath = "/api/playlist/manipulate/tracks"
const playlistRetries = new WeakMap<AxiosRequestConfig, AxiosRequestConfig<{ trackIds: string }>>()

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

const positiveInteger = /^[1-9]\d{0,19}$/
const nonnegativeInteger = /^(0|[1-9]\d{0,19})$/

function invalidInput(msg: string) {
  return new NeteaseRequestError(400, { code: 400, msg })
}

const changeTracks: NeteaseRequestInterceptor = (config, { op, pid, tracks }) => {
  if (!tracks) throw invalidInput("缺少歌曲 ID")
  const trackIds = tracks.split(",")
  config.url = trackPath
  const data = { op, pid, imme: "true" }
  config.data = { ...data, trackIds: JSON.stringify(trackIds) }
  playlistRetries.set(config, {
    data: { ...data, trackIds: JSON.stringify([...trackIds, ...trackIds]) },
    neteaseProtocol: config.neteaseProtocol,
    signal: config.signal,
  })
}

axios.interceptors.response.use((response) => {
  if (playlistRetries.has(response.config)) {
    // The client checks the nested upstream code, including partial failures.
    response.data = { status: response.status, body: response.data }
    response.status = 200
  }
  return response
}, (error: unknown) => {
  if (!isAxiosError<unknown>(error) || !error.response) throw error
  const { response } = error
  const retry = playlistRetries.get(response.config)
  if (!retry) throw error

  const body = response.data
  if (body && typeof body === "object" && "code" in body && body.code === 512) {
    const { data, signal, neteaseProtocol } = retry
    return axios.post<unknown>(trackPath, data, { signal, neteaseProtocol })
  }
  return { ...response, status: 200 }
})

const checkCloudSong: NeteaseRequestInterceptor = (config, { id, md5, bitrate, fileSize }) => {
  if (!hasNeteaseSession(config.neteaseProtocol.cookie)) throw new NeteaseRequestError(401, { code: 401, msg: "请先登录网易云音乐" })
  if ((id !== undefined && !positiveInteger.test(id)) || !md5 || !/^[a-f\d]{32}$/i.test(md5)
    || !bitrate || !positiveInteger.test(bitrate) || !fileSize || !positiveInteger.test(fileSize)) {
    throw invalidInput("无效的歌曲文件信息")
  }
  config.url = "/api/cloud/upload/check/v2"
  config.neteaseProtocol.protocol = "eapi"
  config.neteaseProtocol.preserveResourceIds = true
  config.data = {
    uploadType: 0,
    songs: JSON.stringify([{ md5, songId: id ?? -2, bitrate, fileSize }]),
  }
}

const mapCloudCheckResponse: NeteaseResponseInterceptor = (response) => {
  const check = response.data as { code?: number; data?: { songId?: unknown }[] } | null
  if (check?.code !== 200) return

  const songId = check.data?.[0]?.songId
  const id = typeof songId === "number" && Number.isSafeInteger(songId) ? String(songId) : songId
  response.data = typeof id === "string" && positiveInteger.test(id)
    ? { code: 200, data: { songId: id } }
    : { code: 502, msg: "网易云音乐未返回可导入的歌曲 ID" }
}

const importCloudSong: NeteaseRequestInterceptor = (config, { songId, bitrate, song, artist, album, fileType }) => {
  if (!hasNeteaseSession(config.neteaseProtocol.cookie)) throw new NeteaseRequestError(401, { code: 401, msg: "请先登录网易云音乐" })
  if (!songId || !positiveInteger.test(songId) || !bitrate || !positiveInteger.test(bitrate)
    || !song?.trim() || !fileType || !/^[a-z\d]{1,16}$/i.test(fileType)) {
    throw invalidInput("无效的云盘导入信息")
  }
  const numericId = Number(songId)
  config.url = "/api/cloud/user/song/import"
  config.neteaseProtocol.protocol = "eapi"
  config.data = {
    uploadType: 0,
    songs: JSON.stringify([{
      songId: Number.isSafeInteger(numericId) ? numericId : songId,
      bitrate, song, artist: artist || "未知", album: album || "未知",
      fileName: `${song}.${fileType}`,
    }]),
  }
}

const scrobble: NeteaseRequestInterceptor = (config, { action, id, sourceid, time }) => {
  const { cookie } = config.neteaseProtocol
  if ((action !== "startplay" && action !== "play") || !id || !positiveInteger.test(id)
    || !sourceid || !nonnegativeInteger.test(sourceid)
    || (action === "play" && (!time || !nonnegativeInteger.test(time)))) {
    throw invalidInput("无效的播放记录")
  }

  const desktopCookie = (cookie ?? "").split(";").filter((entry) => entry.trim() && !/^os=/.test(entry.trim()))
  desktopCookie.push("os=osx")
  const log = { id, type: "song", mainsite: "1", mainsiteWeb: "1", content: `id=${sourceid}` }
  config.url = "/api/feedback/weblog"
  config.neteaseProtocol.protocol = "eapi"
  config.neteaseProtocol.host = "clientlog"
  config.neteaseProtocol.cookie = desktopCookie.join("; ")
  config.data = {
    logs: JSON.stringify([{
      action,
      json: action === "play"
        ? { ...log, download: 0, end: "playend", sourceId: sourceid, time, wifi: 0, source: "list" }
        : log,
    }]),
  }
}

export const libraryInterceptors: Readonly<Record<string, NeteaseRequestInterceptor>> = {
  "/user/playlist": (config, params) => {
    config.url = "/api/user/playlist"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { uid: params.uid, ...pagination(params, 30), includeVideo: true }
  },
  "/likelist": (config, { uid }) => {
    config.url = "/api/song/like/get"
    config.neteaseProtocol.protocol = "eapi"
    config.data = { uid }
  },
  "/like": (config, { id, like }) => {
    config.url = "/api/radio/like"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { alg: "itembased", trackId: id, like: like !== "false", time: "3" }
  },
  "/playlist/create": (config, { name, privacy, type }) => {
    config.url = "/api/playlist/create"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { name, privacy: privacy || "0", type: type || "NORMAL" }
  },
  "/playlist/update": (config, params) => {
    config.url = "/api/batch"
    config.neteaseProtocol.protocol = "eapi"
    config.data = updatePlaylist(params)
  },
  "/playlist/delete": (config, { id }) => {
    config.url = "/api/playlist/remove"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { ids: `[${id}]` }
  },
  "/playlist/privacy": (config, { id }) => {
    config.url = "/api/playlist/update/privacy"
    config.neteaseProtocol.protocol = "eapi"
    config.data = { id, privacy: 0 }
  },
  "/playlist/subscribe": (config, { id, t }) => {
    config.url = `/api/playlist/${t === "1" ? "subscribe" : "unsubscribe"}`
    config.data = { id }
  },
  "/playlist/tracks": changeTracks,
  "/song/order/update": (config, { pid, ids }) => {
    config.url = trackPath
    config.neteaseProtocol.protocol = "eapi"
    config.data = { pid, trackIds: ids, op: "update" }
  },
  "/album/sub": (config, { id, t }) => {
    config.url = `/api/album/${t === "1" ? "sub" : "unsub"}`
    config.neteaseProtocol.protocol = "weapi"
    config.data = { id }
  },
  "/album/sublist": (config, params) => {
    config.url = "/api/album/sublist"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { ...pagination(params, 25), total: true }
  },
  "/artist/sub": (config, { id, t }) => {
    config.url = `/api/artist/${t === "1" ? "sub" : "unsub"}`
    config.neteaseProtocol.protocol = "weapi"
    config.data = { artistId: id, artistIds: `[${id}]` }
  },
  "/artist/sublist": (config, params) => {
    config.url = "/api/artist/sublist"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { ...pagination(params, 25), total: true }
  },
  "/mv/sub": (config, { mvid, t }) => {
    config.url = `/api/mv/${t === "1" ? "sub" : "unsub"}`
    config.neteaseProtocol.protocol = "weapi"
    config.data = { mvId: mvid, mvIds: JSON.stringify([mvid]) }
  },
  "/mv/sublist": (config, params) => {
    config.url = "/api/cloudvideo/allvideo/sublist"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { ...pagination(params, 25), total: true }
  },
  "/dj/sub": (config, { rid, t }) => {
    config.url = `/api/djradio/${t === "1" ? "sub" : "unsub"}`
    config.neteaseProtocol.protocol = "weapi"
    config.data = { id: rid }
  },
  "/dj/sublist": (config, params) => {
    config.url = "/api/djradio/get/subed"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { ...pagination(params, 30), total: true }
  },
  "/recommend/songs": (config, { afresh }) => {
    config.url = "/api/v3/discovery/recommend/songs"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { afresh }
  },
  "/recommend/songs/dislike": (config, { id }) => {
    config.url = "/api/v2/discovery/recommend/dislike"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { resId: id, resType: 4, sceneType: 1 }
  },
  "/playmode/intelligence/list": (config, { id, pid, sid, count }) => {
    config.url = "/api/playmode/intelligence/list"
    config.neteaseProtocol.protocol = "eapi"
    config.data = { songId: id, type: "fromPlayOne", playlistId: pid, startMusicId: sid || id, count: count || 1 }
  },
  "/user/cloud": (config, params) => {
    config.url = "/api/v1/cloud/get"
    config.neteaseProtocol.protocol = "weapi"
    config.neteaseProtocol.preserveResourceIds = true
    config.data = pagination(params, 30)
  },
  "/user/cloud/del": (config, { id }) => {
    config.url = "/api/cloud/del"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { songIds: [id] }
  },
  "/cloud/import/check": checkCloudSong,
  "/cloud/import": importCloudSong,
  "/cloud/match": (config, { uid, sid, asid }) => {
    config.url = "/api/cloud/user/song/match"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { userId: uid, songId: sid, adjustSongId: asid }
  },
  "/scrobble": scrobble,
}

export const libraryResponseInterceptors: Readonly<Record<string, NeteaseResponseInterceptor>> = {
  "/cloud/import/check": mapCloudCheckResponse,
}
