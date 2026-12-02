import { isAxiosError } from "axios"

import { describeRequest, neteaseConfig, upstreamResult, type Endpoint, type EndpointInput, type EndpointWorkflow, type RequestEndpoint } from "./endpoint"
import { neteaseAxios as axios } from "./transport"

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

function upstreamCode(body: unknown) {
  return body && typeof body === "object" && "code" in body ? body.code : undefined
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

const changeTracks: EndpointWorkflow = async (input) => {
  const { op, pid, tracks } = input.params
  if (!tracks) return { status: 400, body: { code: 400, msg: "缺少歌曲 ID" } }

  const trackIds = tracks.split(",")
  const data = { op, pid, trackIds: JSON.stringify(trackIds), imme: "true" }
  const config = neteaseConfig(input)
  try {
    const result = await axios.post<unknown>(trackPath, data, config)
    // The client checks the nested service code, including partial failures.
    return { status: 200, body: { status: result.status, body: result.data } }
  } catch (error) {
    if (!isAxiosError(error) || !error.response) throw error
    if (upstreamCode(error.response.data) !== 512) return { status: 200, body: error.response.data }
  }

  // The documented fallback for code 512 repeats the IDs in a single retry.
  return upstreamResult(await axios.post<unknown>(trackPath, {
    ...data, trackIds: JSON.stringify([...trackIds, ...trackIds]),
  }, config))
}

const importCloudSong: EndpointWorkflow = async (input) => {
  const { id, md5, bitrate, fileSize, song, artist, album, fileType } = input.params
  const config = neteaseConfig(input)
  const check = await axios.post<{ code?: number; data?: { songId?: string | number }[] }>("/api/cloud/upload/check/v2", {
    uploadType: 0,
    songs: JSON.stringify([{ md5, songId: id || -2, bitrate, fileSize }]),
  }, config)
  if (check.data?.code !== 200) return upstreamResult(check)

  const songId = check.data.data?.[0]?.songId
  if (songId === undefined || songId === null) {
    return { status: 502, body: { code: 502, msg: "网易云音乐未返回可导入的歌曲 ID" } }
  }

  return upstreamResult(await axios.post<unknown>("/api/cloud/user/song/import", {
    uploadType: 0,
    songs: JSON.stringify([{
      songId, bitrate, song, artist: artist || "未知", album: album || "未知",
      fileName: `${song}.${fileType}`,
    }]),
  }, config))
}

const scrobble: EndpointWorkflow = async (input) => {
  const { id, sourceid, time } = input.params
  const cookie = (input.cookie ?? "").split(";").filter((entry) => entry.trim() && !/^os=/.test(entry.trim()))
  cookie.push("os=osx")
  const config = neteaseConfig(input, { cookie: cookie.join("; "), host: "clientlog" })
  const log = { id, type: "song", mainsite: "1", mainsiteWeb: "1", content: `id=${sourceid}` }
  const path = "/api/feedback/weblog"
  const startplay = await axios.post<unknown>(path, {
    logs: JSON.stringify([{ action: "startplay", json: log }]),
  }, config)

  const play = await axios.post<unknown>(path, {
    logs: JSON.stringify([{
      action: "play",
      json: { ...log, download: 0, end: "playend", sourceId: sourceid, time, wifi: 0, source: "list" },
    }]),
  }, config)

  return {
    status: 200,
    body: { code: 200, data: "success", details: { startplay: startplay.data, play: play.data } },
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
  ["/user/cloud", describeRequest("/api/v1/cloud/get", "weapi", (params) => pagination(params, 30))],
  ["/user/cloud/del", describeRequest("/api/cloud/del", "weapi", ({ id }) => ({ songIds: [id] }))],
  ["/cloud/import", importCloudSong],
  ["/cloud/match", describeRequest("/api/cloud/user/song/match", "weapi", ({ uid, sid, asid }) => ({
    userId: uid, songId: sid, adjustSongId: asid,
  }))],
  ["/scrobble", scrobble],
])
