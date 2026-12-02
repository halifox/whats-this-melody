import type { Endpoint, EndpointInput } from "./endpoint"
import { requestUpstream } from "./transport"

type Params = EndpointInput["params"]
type Payload = Record<string, unknown>
type Options = NonNullable<Parameters<typeof requestUpstream>[2]>

function request(
  input: EndpointInput,
  path: string,
  data: Payload,
  options: Options = {},
) {
  return requestUpstream(path, data, { cookie: input.cookie, signal: input.signal, clientIp: input.clientIp, ...options })
}

function endpoint(path: string, data: (params: Params) => Payload, options?: Options): Endpoint {
  return (input) => request(input, path, data(input.params), options)
}

const web = { protocol: "weapi" } as const
const trackPath = "/api/playlist/manipulate/tracks"

function pagination({ limit, offset }: Params, defaultLimit: number) {
  return { limit: limit || defaultLimit, offset: offset || 0 }
}

function collection(path: string, defaultLimit = 25) {
  return endpoint(path, (params) => ({ ...pagination(params, defaultLimit), total: true }), web)
}

function subscribe(path: string, data: (params: Params) => Payload): Endpoint {
  return (input) => request(input, `/api/${path}/${input.params.t === "1" ? "sub" : "unsub"}`, data(input.params), web)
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

const changeTracks: Endpoint = async (input) => {
  const { op, pid, tracks } = input.params
  if (!tracks) return { status: 400, body: { code: 400, msg: "缺少歌曲 ID" } }

  const trackIds = tracks.split(",")
  const data = { op, pid, trackIds: JSON.stringify(trackIds), imme: "true" }
  const result = await request(input, trackPath, data)
  if (result.status === 200) {
    // The client checks the nested service code, including partial failures.
    return { status: 200, body: { status: result.status, body: result.body } }
  }
  if (upstreamCode(result.body) === 512) {
    // The documented Netease fallback for this explicit rejection repeats the IDs.
    return request(input, trackPath, { ...data, trackIds: JSON.stringify([...trackIds, ...trackIds]) })
  }
  return { status: 200, body: result.body }
}

const importCloudSong: Endpoint = async (input) => {
  const { id, md5, bitrate, fileSize, song, artist, album, fileType } = input.params
  const check = await request(input, "/api/cloud/upload/check/v2", {
    uploadType: 0,
    songs: JSON.stringify([{ md5, songId: id || -2, bitrate, fileSize }]),
  })
  if (check.status !== 200 || upstreamCode(check.body) !== 200) return check

  const body = check.body as { data?: { songId?: string | number }[] }
  const songId = body.data?.[0]?.songId
  if (songId === undefined || songId === null) {
    return { status: 502, body: { code: 502, msg: "网易云音乐未返回可导入的歌曲 ID" } }
  }

  return request(input, "/api/cloud/user/song/import", {
    uploadType: 0,
    songs: JSON.stringify([{
      songId, bitrate, song, artist: artist || "未知", album: album || "未知",
      fileName: `${song}.${fileType}`,
    }]),
  })
}

const scrobble: Endpoint = async (input) => {
  const { id, sourceid, time } = input.params
  const cookie = (input.cookie ?? "").split(";").filter((entry) => entry.trim() && !/^os=/.test(entry.trim()))
  cookie.push("os=osx")
  const options = { cookie: cookie.join("; "), host: "clientlog" } satisfies Options
  const log = { id, type: "song", mainsite: "1", mainsiteWeb: "1", content: `id=${sourceid}` }
  const path = "/api/feedback/weblog"
  const startplay = await request(input, path, {
    logs: JSON.stringify([{ action: "startplay", json: log }]),
  }, options)
  if (startplay.status !== 200) return startplay

  const play = await request(input, path, {
    logs: JSON.stringify([{
      action: "play",
      json: { ...log, download: 0, end: "playend", sourceId: sourceid, time, wifi: 0, source: "list" },
    }]),
  }, options)
  if (play.status !== 200) return play

  return {
    status: 200,
    body: { code: 200, data: "success", details: { startplay: startplay.body, play: play.body } },
  }
}

export const libraryEndpoints: ReadonlyMap<string, Endpoint> = new Map([
  ["/user/playlist", endpoint("/api/user/playlist", (params) => ({
    uid: params.uid, ...pagination(params, 30), includeVideo: true,
  }), web)],
  ["/likelist", endpoint("/api/song/like/get", ({ uid }) => ({ uid }))],
  ["/like", endpoint("/api/radio/like", ({ id, like }) => ({
    alg: "itembased", trackId: id, like: like !== "false", time: "3",
  }), web)],
  ["/playlist/create", endpoint("/api/playlist/create", ({ name, privacy, type }) => ({
    name, privacy: privacy || "0", type: type || "NORMAL",
  }), web)],
  ["/playlist/update", endpoint("/api/batch", updatePlaylist)],
  ["/playlist/delete", endpoint("/api/playlist/remove", ({ id }) => ({ ids: `[${id}]` }), web)],
  ["/playlist/privacy", endpoint("/api/playlist/update/privacy", ({ id }) => ({ id, privacy: 0 }))],
  ["/playlist/subscribe", (input) => request(
    input, `/api/playlist/${input.params.t === "1" ? "subscribe" : "unsubscribe"}`,
    { id: input.params.id },
  )],
  ["/playlist/tracks", changeTracks],
  ["/song/order/update", endpoint(trackPath, ({ pid, ids }) => ({ pid, trackIds: ids, op: "update" }))],
  ["/album/sub", subscribe("album", ({ id }) => ({ id }))],
  ["/album/sublist", collection("/api/album/sublist")],
  ["/artist/sub", subscribe("artist", ({ id }) => ({ artistId: id, artistIds: `[${id}]` }))],
  ["/artist/sublist", collection("/api/artist/sublist")],
  ["/mv/sub", subscribe("mv", ({ mvid }) => ({ mvId: mvid, mvIds: JSON.stringify([mvid]) }))],
  ["/mv/sublist", collection("/api/cloudvideo/allvideo/sublist")],
  ["/dj/sub", subscribe("djradio", ({ rid }) => ({ id: rid }))],
  ["/dj/sublist", collection("/api/djradio/get/subed", 30)],
  ["/recommend/songs", endpoint("/api/v3/discovery/recommend/songs", ({ afresh }) => ({ afresh }), web)],
  ["/recommend/songs/dislike", endpoint("/api/v2/discovery/recommend/dislike", ({ id }) => ({
    resId: id, resType: 4, sceneType: 1,
  }), web)],
  ["/playmode/intelligence/list", endpoint("/api/playmode/intelligence/list", ({ id, pid, sid, count }) => ({
    songId: id, type: "fromPlayOne", playlistId: pid, startMusicId: sid || id, count: count || 1,
  }))],
  ["/user/cloud", endpoint("/api/v1/cloud/get", (params) => pagination(params, 30), web)],
  ["/user/cloud/del", endpoint("/api/cloud/del", ({ id }) => ({ songIds: [id] }), web)],
  ["/cloud/import", importCloudSong],
  ["/cloud/match", endpoint("/api/cloud/user/song/match", ({ uid, sid, asid }) => ({
    userId: uid, songId: sid, adjustSongId: asid,
  }), web)],
  ["/scrobble", scrobble],
])
