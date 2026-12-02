import { describeRequest, type Endpoint, type EndpointInput, type RequestEndpoint } from "./endpoint"

type Params = EndpointInput["params"]
type Protocol = "eapi" | "weapi" | "xeapi"

function vividRequest(
  path: string,
  data: (params: Params) => Record<string, unknown>,
  protocol: Protocol,
): RequestEndpoint {
  return ({ params, cookie }) => ({
    path,
    data: data(params),
    protocol: { protocol, cookie: params.level === "vivid" ? vividCookie(cookie) : cookie },
  })
}

function vividCookie(cookie?: string) {
  const entries = (cookie ?? "").split(";").map((entry) => entry.trim())
  const preserved = entries.filter((entry) => entry && !/^(os|appver)\s*=/.test(entry))
  return [...preserved, "os=android", "appver=9.5.61"].join("; ")
}

const resourceTypes = new Map([
  ["0", "R_SO_4_"], ["1", "R_MV_5_"], ["2", "A_PL_0_"], ["3", "R_AL_3_"],
  ["4", "A_DJ_1_"], ["5", "R_VI_62_"], ["6", "A_EV_2_"], ["7", "A_DR_14_"],
])

function threadId(type: string | undefined, id: string | undefined) {
  return `${resourceTypes.get(type || "0")}${id}`
}

function hugTarget(params: Params) {
  return {
    targetUserId: params.uid,
    commentId: params.cid,
    threadId: threadId(params.type, params.sid),
  }
}

function comments(params: Params) {
  const pageNo = params.pageNo || 1
  const pageSize = params.pageSize || 20
  const requestedSort = Number(params.sortType) || 99
  const sortType = requestedSort === 1 ? 99 : requestedSort
  const offset = (Number(pageNo) - 1) * Number(pageSize)
  let cursor: string | number = ""
  if (sortType === 99) cursor = offset
  if (sortType === 2) cursor = `normalHot#${offset}`
  if (sortType === 3) cursor = params.cursor || "0"
  return {
    threadId: threadId(params.type, params.id),
    pageNo,
    pageSize,
    showInner: params.showInner || true,
    cursor,
    sortType,
  }
}

function songUrlData(params: Params) {
  return {
    ids: `[${params.id}]`,
    level: params.level,
    encodeType: params.level === "vivid" ? "mp3" : "flac",
    ...(params.level === "sky" ? { immerseType: params.immerseType || "c51" } : {}),
  }
}

const songUrl: RequestEndpoint = ({ params }) => {
  const ids = (params.id ?? "").split(",")
  function sortTracks(body: unknown) {
    const result = body as { data?: Array<{ id: number | string }> } | undefined
    if (!Array.isArray(result?.data)) return body
    const data = [...result.data].sort((left, right) => ids.indexOf(String(left.id)) - ids.indexOf(String(right.id)))
    return { ...result, data }
  }

  return {
    path: "/api/song/enhance/player/url",
    data: { ids: JSON.stringify(ids), br: Number.parseInt(params.br || "999000", 10) },
    protocol: { protocol: "eapi" },
    mapBody: ({ data }) => sortTracks(data),
    mapErrorBody: sortTracks,
  }
}

const hotComments: RequestEndpoint = ({ params }) => {
  if (!params.id || !/^[\w-]+$/.test(params.id)) {
    return { status: 400, body: { code: 400, message: "评论资源 ID 无效" } }
  }
  return {
    path: `/api/v1/resource/hotcomments/${threadId(params.type, params.id)}`,
    data: {
      rid: params.id,
      limit: params.limit || 20,
      offset: params.offset || 0,
      beforeTime: params.before || 0,
    },
    protocol: { protocol: "weapi" },
  }
}

const resourceLike: RequestEndpoint = ({ params }) => ({
  path: `/api/resource/${Number(params.t) === 1 ? "like" : "unlike"}`,
  data: { threadId: params.type === "6" ? params.threadId : threadId(params.type, params.id) },
  protocol: { protocol: "weapi" },
})

export const mediaEndpoints = new Map<string, Endpoint>([
  ["/song/url", songUrl],
  ["/song/url/v1", vividRequest("/api/song/enhance/player/url/v1", songUrlData, "xeapi")],
  ["/song/download/url/v1", vividRequest("/api/song/enhance/download/url/v1", ({ id, level }) => ({
    id, immerseType: "c51", level,
  }), "eapi")],
  ["/song/music/detail", describeRequest("/api/song/music/detail/get", "eapi", ({ id }) => ({ songId: id }))],
  ["/song/dynamic/cover", describeRequest("/api/songplay/dynamic-cover", "eapi", ({ id }) => ({ songId: id }))],
  ["/lyric/new", describeRequest("/api/song/lyric/v1", "eapi", ({ id }) => ({
    id, cp: false, tv: 0, lv: 0, rv: 0, kv: 0, yv: 0, ytv: 0, yrv: 0,
  }))],
  ["/mv/detail", describeRequest("/api/v1/mv/detail", "weapi", ({ mvid }) => ({ id: mvid }))],
  ["/mv/url", describeRequest("/api/song/enhance/play/mv/url", "weapi", ({ id, r }) => ({
    id, r: r || 1080,
  }))],
  ["/mv/detail/info", describeRequest("/api/comment/commentthread/info", "weapi", ({ mvid }) => ({
    threadid: threadId("1", mvid), composeliked: true,
  }))],
  ["/mv/all", describeRequest("/api/mv/all", "eapi", ({ area, type, order, offset, limit }) => ({
    tags: JSON.stringify({ 地区: area || "全部", 类型: type || "全部", 排序: order || "上升最快" }),
    offset: offset || 0,
    total: "true",
    limit: limit || 30,
  }))],
  ["/video/detail", describeRequest("/api/cloudvideo/v1/video/detail", "weapi", ({ id }) => ({ id }))],
  ["/video/url", describeRequest("/api/cloudvideo/playurl", "weapi", ({ id, resolution, res, r }) => ({
    ids: JSON.stringify([id]),
    resolution: res || resolution || r || 1080,
  }))],
  ["/video/detail/info", describeRequest("/api/comment/commentthread/info", "weapi", ({ vid }) => ({
    threadid: threadId("5", vid), composeliked: true,
  }))],
  ["/dj/catelist", describeRequest("/api/djradio/category/get", "weapi")],
  ["/dj/toplist", describeRequest("/api/djradio/toplist", "weapi", ({ limit, offset, type }) => ({
    limit: limit || 100, offset: offset || 0, type: type === "hot" ? 1 : "0",
  }))],
  ["/dj/category/recommend", describeRequest("/api/djradio/home/category/recommend", "weapi")],
  ["/dj/radio/hot", describeRequest("/api/djradio/hot", "weapi", ({ cateId, limit, offset }) => ({
    cateId, limit: limit || 30, offset: offset || 0,
  }))],
  ["/dj/recommend/type", describeRequest("/api/djradio/recommend", "weapi", ({ type }) => ({ cateId: type }))],
  ["/dj/detail", describeRequest("/api/djradio/v2/get", "weapi", ({ rid }) => ({ id: rid }))],
  ["/dj/program", describeRequest("/api/dj/program/byradio", "weapi", ({ rid, limit, offset, asc }) => ({
    radioId: rid, limit: limit || 30, offset: offset || 0, asc: asc === "" ? asc : asc === "true" || asc === "1",
  }))],
  ["/dj/program/detail", describeRequest("/api/dj/program/detail", "weapi", ({ id }) => ({ id }))],
  ["/dj/recommend", describeRequest("/api/djradio/recommend/v1", "weapi")],
  ["/comment/new", describeRequest("/api/v2/resource/comments", "eapi", comments)],
  ["/comment/hot", hotComments],
  ["/comment/hug/list", describeRequest("/api/v2/resource/comments/hug/list", "eapi", (params) => ({
    ...hugTarget(params),
    cursor: params.cursor || "-1",
    pageNo: params.page || 1,
    idCursor: params.idCursor || -1,
    pageSize: params.pageSize || 100,
  }))],
  ["/hug/comment", describeRequest("/api/v2/resource/comments/hug/listener", "eapi", hugTarget)],
  ["/resource/like", resourceLike],
  ["/personal_fm", describeRequest("/api/v1/radio/get", "weapi")],
  ["/fm_trash", describeRequest("/api/radio/trash/add", "weapi", ({ id, time }) => ({
    songId: id, alg: "RT", time: time || 25,
  }))],
])
