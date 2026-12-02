import type { Endpoint, EndpointInput } from "./endpoint"
import { requestUpstream } from "./transport"

type Params = EndpointInput["params"]
type Protocol = "eapi" | "weapi" | "xeapi"

function upstream(
  path: string,
  data: (params: Params) => Record<string, unknown>,
  protocol: Protocol = "eapi",
  useVividProfile = false,
): Endpoint {
  return ({ params, cookie, clientIp, signal }) => requestUpstream(path, data(params), {
    protocol,
    cookie: useVividProfile && params.level === "vivid" ? vividCookie(cookie) : cookie,
    clientIp,
    signal,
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

const songUrl: Endpoint = async ({ params, cookie, clientIp, signal }) => {
  const ids = (params.id ?? "").split(",")
  const result = await requestUpstream("/api/song/enhance/player/url", {
    ids: JSON.stringify(ids),
    br: Number.parseInt(params.br || "999000", 10),
  }, { protocol: "eapi", cookie, clientIp, signal })
  const body = result.body as { data?: Array<{ id: number | string }> } | undefined
  if (!Array.isArray(body?.data)) return result
  const data = [...body.data].sort((left, right) => ids.indexOf(String(left.id)) - ids.indexOf(String(right.id)))
  return { ...result, body: { ...body, data } }
}

const hotComments: Endpoint = ({ params, cookie, clientIp, signal }) => {
  if (!params.id || !/^[\w-]+$/.test(params.id)) {
    return Promise.resolve({ status: 400, body: { code: 400, message: "评论资源 ID 无效" } })
  }
  return requestUpstream(`/api/v1/resource/hotcomments/${threadId(params.type, params.id)}`, {
    rid: params.id,
    limit: params.limit || 20,
    offset: params.offset || 0,
    beforeTime: params.before || 0,
  }, { protocol: "weapi", cookie, clientIp, signal })
}

const resourceLike: Endpoint = ({ params, cookie, clientIp, signal }) => {
  const action = Number(params.t) === 1 ? "like" : "unlike"
  return requestUpstream(`/api/resource/${action}`, {
    threadId: params.type === "6" ? params.threadId : threadId(params.type, params.id),
  }, { protocol: "weapi", cookie, clientIp, signal })
}

export const mediaEndpoints = new Map<string, Endpoint>([
  ["/song/url", songUrl],
  ["/song/url/v1", upstream("/api/song/enhance/player/url/v1", songUrlData, "xeapi", true)],
  ["/song/download/url/v1", upstream("/api/song/enhance/download/url/v1", ({ id, level }) => ({
    id, immerseType: "c51", level,
  }), "eapi", true)],
  ["/song/music/detail", upstream("/api/song/music/detail/get", ({ id }) => ({ songId: id }))],
  ["/song/dynamic/cover", upstream("/api/songplay/dynamic-cover", ({ id }) => ({ songId: id }))],
  ["/lyric/new", upstream("/api/song/lyric/v1", ({ id }) => ({
    id, cp: false, tv: 0, lv: 0, rv: 0, kv: 0, yv: 0, ytv: 0, yrv: 0,
  }))],
  ["/mv/detail", upstream("/api/v1/mv/detail", ({ mvid }) => ({ id: mvid }), "weapi")],
  ["/mv/url", upstream("/api/song/enhance/play/mv/url", ({ id, r }) => ({
    id, r: r || 1080,
  }), "weapi")],
  ["/mv/detail/info", upstream("/api/comment/commentthread/info", ({ mvid }) => ({
    threadid: threadId("1", mvid), composeliked: true,
  }), "weapi")],
  ["/mv/all", upstream("/api/mv/all", ({ area, type, order, offset, limit }) => ({
    tags: JSON.stringify({ 地区: area || "全部", 类型: type || "全部", 排序: order || "上升最快" }),
    offset: offset || 0,
    total: "true",
    limit: limit || 30,
  }))],
  ["/video/detail", upstream("/api/cloudvideo/v1/video/detail", ({ id }) => ({ id }), "weapi")],
  ["/video/url", upstream("/api/cloudvideo/playurl", ({ id, resolution, res, r }) => ({
    ids: JSON.stringify([id]),
    resolution: res || resolution || r || 1080,
  }), "weapi")],
  ["/video/detail/info", upstream("/api/comment/commentthread/info", ({ vid }) => ({
    threadid: threadId("5", vid), composeliked: true,
  }), "weapi")],
  ["/dj/catelist", upstream("/api/djradio/category/get", () => ({}), "weapi")],
  ["/dj/toplist", upstream("/api/djradio/toplist", ({ limit, offset, type }) => ({
    limit: limit || 100, offset: offset || 0, type: type === "hot" ? 1 : "0",
  }), "weapi")],
  ["/dj/category/recommend", upstream("/api/djradio/home/category/recommend", () => ({}), "weapi")],
  ["/dj/radio/hot", upstream("/api/djradio/hot", ({ cateId, limit, offset }) => ({
    cateId, limit: limit || 30, offset: offset || 0,
  }), "weapi")],
  ["/dj/recommend/type", upstream("/api/djradio/recommend", ({ type }) => ({ cateId: type }), "weapi")],
  ["/dj/detail", upstream("/api/djradio/v2/get", ({ rid }) => ({ id: rid }), "weapi")],
  ["/dj/program", upstream("/api/dj/program/byradio", ({ rid, limit, offset, asc }) => ({
    radioId: rid, limit: limit || 30, offset: offset || 0, asc: asc === "" ? asc : asc === "true" || asc === "1",
  }), "weapi")],
  ["/dj/program/detail", upstream("/api/dj/program/detail", ({ id }) => ({ id }), "weapi")],
  ["/dj/recommend", upstream("/api/djradio/recommend/v1", () => ({}), "weapi")],
  ["/comment/new", upstream("/api/v2/resource/comments", comments)],
  ["/comment/hot", hotComments],
  ["/comment/hug/list", upstream("/api/v2/resource/comments/hug/list", (params) => ({
    ...hugTarget(params),
    cursor: params.cursor || "-1",
    pageNo: params.page || 1,
    idCursor: params.idCursor || -1,
    pageSize: params.pageSize || 100,
  }))],
  ["/hug/comment", upstream("/api/v2/resource/comments/hug/listener", hugTarget)],
  ["/resource/like", resourceLike],
  ["/personal_fm", upstream("/api/v1/radio/get", () => ({}), "weapi")],
  ["/fm_trash", upstream("/api/radio/trash/add", ({ id, time }) => ({
    songId: id, alg: "RT", time: time || 25,
  }), "weapi")],
])
