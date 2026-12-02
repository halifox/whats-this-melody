import { describeRequest, type Endpoint, type EndpointInput, type RequestEndpoint } from "./endpoint"
import { hasNeteaseSession } from "./transport"

type Params = EndpointInput["params"]
type Payload = Record<string, unknown>

const web = { protocol: "weapi" } as const
const trackPath = "/api/playlist/manipulate/tracks"

function pagination({ limit, offset }: Params, defaultLimit: number) {
  return { limit: limit || defaultLimit, offset: offset || 0 }
}

function collection(path: string, defaultLimit = 25) {
  return describeRequest(path, "weapi", (params) => ({ ...pagination(params, defaultLimit), total: true }))
}

function subscribe(path: string, data: (params: Params) => Payload): RequestEndpoint {
  return ({ params }) => ({
    path: `/api/${path}/${params.t === "1" ? "sub" : "unsub"}`,
    data: data(params),
    protocol: web,
  })
}

function updatePlaylist({ id, desc, tags, name }: Params) {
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
  return { status: 400, body: { code: 400, msg } }
}

const changeTracks: RequestEndpoint = ({ params: { op, pid, tracks } }) => {
  if (!tracks) return invalidInput("缺少歌曲 ID")
  const trackIds = tracks.split(",")
  return {
    path: trackPath,
    data: { op, pid, trackIds: JSON.stringify(trackIds), imme: "true" },
    // The documented fallback for code 512 repeats the IDs in a single retry.
    retryTrackIds: JSON.stringify([...trackIds, ...trackIds]),
  }
}

const cloudLoginRequired = { status: 401, body: { code: 401, msg: "请先登录网易云音乐" } }

const checkCloudSong: RequestEndpoint = ({ params: { id, md5, bitrate, fileSize }, cookie }) => {
  if (!hasNeteaseSession(cookie)) return cloudLoginRequired
  if ((id !== undefined && !positiveInteger.test(id)) || !md5 || !/^[a-f\d]{32}$/i.test(md5)
    || !bitrate || !positiveInteger.test(bitrate) || !fileSize || !positiveInteger.test(fileSize)) {
    return invalidInput("无效的歌曲文件信息")
  }
  return {
    path: "/api/cloud/upload/check/v2",
    protocol: { protocol: "eapi", preserveResourceIds: true },
    data: {
      uploadType: 0,
      songs: JSON.stringify([{ md5, songId: id ?? -2, bitrate, fileSize }]),
    },
    mapBody: ({ data }) => {
      const check = data as { code?: number; data?: { songId?: unknown }[] } | null
      if (check?.code !== 200) return data

      const songId = check.data?.[0]?.songId
      const id = typeof songId === "number" && Number.isSafeInteger(songId) ? String(songId) : songId
      if (typeof id !== "string" || !positiveInteger.test(id)) {
        return { code: 502, msg: "网易云音乐未返回可导入的歌曲 ID" }
      }
      return { code: 200, data: { songId: id } }
    },
  }
}

const importCloudSong: RequestEndpoint = ({ params: { songId, bitrate, song, artist, album, fileType }, cookie }) => {
  if (!hasNeteaseSession(cookie)) return cloudLoginRequired
  if (!songId || !positiveInteger.test(songId) || !bitrate || !positiveInteger.test(bitrate)
    || !song?.trim() || !fileType || !/^[a-z\d]{1,16}$/i.test(fileType)) {
    return invalidInput("无效的云盘导入信息")
  }
  const numericId = Number(songId)
  return {
    path: "/api/cloud/user/song/import",
    protocol: { protocol: "eapi" },
    data: {
      uploadType: 0,
      songs: JSON.stringify([{
        songId: Number.isSafeInteger(numericId) ? numericId : songId,
        bitrate, song, artist: artist || "未知", album: album || "未知",
        fileName: `${song}.${fileType}`,
      }]),
    },
  }
}

const scrobble: RequestEndpoint = ({ params: { action, id, sourceid, time }, cookie }) => {
  if ((action !== "startplay" && action !== "play") || !id || !positiveInteger.test(id)
    || !sourceid || !nonnegativeInteger.test(sourceid)
    || (action === "play" && (!time || !nonnegativeInteger.test(time)))) {
    return invalidInput("无效的播放记录")
  }

  const desktopCookie = (cookie ?? "").split(";").filter((entry) => entry.trim() && !/^os=/.test(entry.trim()))
  desktopCookie.push("os=osx")
  const log = { id, type: "song", mainsite: "1", mainsiteWeb: "1", content: `id=${sourceid}` }
  return {
    path: "/api/feedback/weblog",
    protocol: { protocol: "eapi", host: "clientlog", cookie: desktopCookie.join("; ") },
    data: {
      logs: JSON.stringify([{
        action,
        json: action === "play"
          ? { ...log, download: 0, end: "playend", sourceId: sourceid, time, wifi: 0, source: "list" }
          : log,
      }]),
    },
  }
}

export const libraryEndpoints: ReadonlyMap<string, Endpoint> = new Map<string, Endpoint>([
  ["/user/playlist", describeRequest("/api/user/playlist", "weapi", (params) => ({
    uid: params.uid, ...pagination(params, 30), includeVideo: true,
  }))],
  ["/likelist", describeRequest("/api/song/like/get", "eapi", ({ uid }) => ({ uid }))],
  ["/like", describeRequest("/api/radio/like", "weapi", ({ id, like }) => ({
    alg: "itembased", trackId: id, like: like !== "false", time: "3",
  }))],
  ["/playlist/create", describeRequest("/api/playlist/create", "weapi", ({ name, privacy, type }) => ({
    name, privacy: privacy || "0", type: type || "NORMAL",
  }))],
  ["/playlist/update", describeRequest("/api/batch", "eapi", updatePlaylist)],
  ["/playlist/delete", describeRequest("/api/playlist/remove", "weapi", ({ id }) => ({ ids: `[${id}]` }))],
  ["/playlist/privacy", describeRequest("/api/playlist/update/privacy", "eapi", ({ id }) => ({ id, privacy: 0 }))],
  ["/playlist/subscribe", ({ params }) => ({
    path: `/api/playlist/${params.t === "1" ? "subscribe" : "unsubscribe"}`,
    data: { id: params.id },
  })],
  ["/playlist/tracks", changeTracks],
  ["/song/order/update", describeRequest(trackPath, "eapi", ({ pid, ids }) => ({ pid, trackIds: ids, op: "update" }))],
  ["/album/sub", subscribe("album", ({ id }) => ({ id }))],
  ["/album/sublist", collection("/api/album/sublist")],
  ["/artist/sub", subscribe("artist", ({ id }) => ({ artistId: id, artistIds: `[${id}]` }))],
  ["/artist/sublist", collection("/api/artist/sublist")],
  ["/mv/sub", subscribe("mv", ({ mvid }) => ({ mvId: mvid, mvIds: JSON.stringify([mvid]) }))],
  ["/mv/sublist", collection("/api/cloudvideo/allvideo/sublist")],
  ["/dj/sub", subscribe("djradio", ({ rid }) => ({ id: rid }))],
  ["/dj/sublist", collection("/api/djradio/get/subed", 30)],
  ["/recommend/songs", describeRequest("/api/v3/discovery/recommend/songs", "weapi", ({ afresh }) => ({ afresh }))],
  ["/recommend/songs/dislike", describeRequest("/api/v2/discovery/recommend/dislike", "weapi", ({ id }) => ({
    resId: id, resType: 4, sceneType: 1,
  }))],
  ["/playmode/intelligence/list", describeRequest("/api/playmode/intelligence/list", "eapi", ({ id, pid, sid, count }) => ({
    songId: id, type: "fromPlayOne", playlistId: pid, startMusicId: sid || id, count: count || 1,
  }))],
  ["/user/cloud", ({ params }) => ({
    path: "/api/v1/cloud/get",
    data: pagination(params, 30),
    protocol: { protocol: "weapi", preserveResourceIds: true },
  })],
  ["/user/cloud/del", describeRequest("/api/cloud/del", "weapi", ({ id }) => ({ songIds: [id] }))],
  ["/cloud/import/check", checkCloudSong],
  ["/cloud/import", importCloudSong],
  ["/cloud/match", describeRequest("/api/cloud/user/song/match", "weapi", ({ uid, sid, asid }) => ({
    userId: uid, songId: sid, adjustSongId: asid,
  }))],
  ["/scrobble", scrobble],
])
