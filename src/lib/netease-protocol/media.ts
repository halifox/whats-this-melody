import { NeteaseRequestError } from "./request-error"
import type { NeteaseParams, NeteaseRequestInterceptor } from "./routes"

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

function hugTarget(params: NeteaseParams) {
  return {
    targetUserId: params.uid,
    commentId: params.cid,
    threadId: threadId(params.type, params.sid),
  }
}

export const mediaInterceptors: Record<string, NeteaseRequestInterceptor> = {
  "/song/url": (config, { id, br }) => {
    config.url = "/api/song/enhance/player/url"
    config.neteaseProtocol.protocol = "eapi"
    config.data = { ids: JSON.stringify((id ?? "").split(",")), br: Number.parseInt(br || "999000", 10) }
  },
  "/song/url/v1": (config, { id, level, immerseType }) => {
    config.url = "/api/song/enhance/player/url/v1"
    config.neteaseProtocol.protocol = "xeapi"
    if (level === "vivid") config.neteaseProtocol.cookie = vividCookie(config.neteaseProtocol.cookie)
    config.data = {
      ids: `[${id}]`,
      level,
      encodeType: level === "vivid" ? "mp3" : "flac",
      ...(level === "sky" ? { immerseType: immerseType || "c51" } : {}),
    }
  },
  "/song/download/url/v1": (config, { id, level }) => {
    config.url = "/api/song/enhance/download/url/v1"
    config.neteaseProtocol.protocol = "eapi"
    if (level === "vivid") config.neteaseProtocol.cookie = vividCookie(config.neteaseProtocol.cookie)
    config.data = { id, immerseType: "c51", level }
  },
  "/song/music/detail": (config, { id }) => {
    config.url = "/api/song/music/detail/get"
    config.neteaseProtocol.protocol = "eapi"
    config.data = { songId: id }
  },
  "/song/dynamic/cover": (config, { id }) => {
    config.url = "/api/songplay/dynamic-cover"
    config.neteaseProtocol.protocol = "eapi"
    config.data = { songId: id }
  },
  "/lyric/new": (config, { id }) => {
    config.url = "/api/song/lyric/v1"
    config.neteaseProtocol.protocol = "eapi"
    config.data = { id, cp: false, tv: 0, lv: 0, rv: 0, kv: 0, yv: 0, ytv: 0, yrv: 0 }
  },
  "/mv/detail": (config, { mvid }) => {
    config.url = "/api/v1/mv/detail"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { id: mvid }
  },
  "/mv/url": (config, { id, r }) => {
    config.url = "/api/song/enhance/play/mv/url"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { id, r: r || 1080 }
  },
  "/mv/detail/info": (config, { mvid }) => {
    config.url = "/api/comment/commentthread/info"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { threadid: threadId("1", mvid), composeliked: true }
  },
  "/mv/all": (config, { area, type, order, offset, limit }) => {
    config.url = "/api/mv/all"
    config.neteaseProtocol.protocol = "eapi"
    config.data = {
      tags: JSON.stringify({ 地区: area || "全部", 类型: type || "全部", 排序: order || "上升最快" }),
      offset: offset || 0,
      total: "true",
      limit: limit || 30,
    }
  },
  "/video/detail": (config, { id }) => {
    config.url = "/api/cloudvideo/v1/video/detail"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { id }
  },
  "/video/url": (config, { id, resolution, res, r }) => {
    config.url = "/api/cloudvideo/playurl"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { ids: JSON.stringify([id]), resolution: res || resolution || r || 1080 }
  },
  "/video/detail/info": (config, { vid }) => {
    config.url = "/api/comment/commentthread/info"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { threadid: threadId("5", vid), composeliked: true }
  },
  "/dj/catelist": (config) => {
    config.url = "/api/djradio/category/get"
    config.neteaseProtocol.protocol = "weapi"
  },
  "/dj/toplist": (config, { limit, offset, type }) => {
    config.url = "/api/djradio/toplist"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { limit: limit || 100, offset: offset || 0, type: type === "hot" ? 1 : "0" }
  },
  "/dj/category/recommend": (config) => {
    config.url = "/api/djradio/home/category/recommend"
    config.neteaseProtocol.protocol = "weapi"
  },
  "/dj/radio/hot": (config, { cateId, limit, offset }) => {
    config.url = "/api/djradio/hot"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { cateId, limit: limit || 30, offset: offset || 0 }
  },
  "/dj/recommend/type": (config, { type }) => {
    config.url = "/api/djradio/recommend"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { cateId: type }
  },
  "/dj/detail": (config, { rid }) => {
    config.url = "/api/djradio/v2/get"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { id: rid }
  },
  "/dj/program": (config, { rid, limit, offset, asc }) => {
    config.url = "/api/dj/program/byradio"
    config.neteaseProtocol.protocol = "weapi"
    config.data = {
      radioId: rid, limit: limit || 30, offset: offset || 0, asc: asc === "" ? asc : asc === "true" || asc === "1",
    }
  },
  "/dj/program/detail": (config, { id }) => {
    config.url = "/api/dj/program/detail"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { id }
  },
  "/dj/recommend": (config) => {
    config.url = "/api/djradio/recommend/v1"
    config.neteaseProtocol.protocol = "weapi"
  },
  "/comment/new": (config, params) => {
    config.url = "/api/v2/resource/comments"
    config.neteaseProtocol.protocol = "eapi"
    const pageNo = params.pageNo || 1
    const pageSize = params.pageSize || 20
    const requestedSort = Number(params.sortType) || 99
    const sortType = requestedSort === 1 ? 99 : requestedSort
    const offset = (Number(pageNo) - 1) * Number(pageSize)
    let cursor: string | number = ""
    if (sortType === 99) cursor = offset
    if (sortType === 2) cursor = `normalHot#${offset}`
    if (sortType === 3) cursor = params.cursor || "0"
    config.data = {
      threadId: threadId(params.type, params.id),
      pageNo,
      pageSize,
      showInner: params.showInner || true,
      cursor,
      sortType,
    }
  },
  "/comment/hot": (config, { id, type, limit, offset, before }) => {
    if (!id || !/^[\w-]+$/.test(id)) throw new NeteaseRequestError(400, { code: 400, message: "评论资源 ID 无效" })
    config.url = `/api/v1/resource/hotcomments/${threadId(type, id)}`
    config.neteaseProtocol.protocol = "weapi"
    config.data = { rid: id, limit: limit || 20, offset: offset || 0, beforeTime: before || 0 }
  },
  "/comment/hug/list": (config, params) => {
    config.url = "/api/v2/resource/comments/hug/list"
    config.neteaseProtocol.protocol = "eapi"
    config.data = {
      ...hugTarget(params),
      cursor: params.cursor || "-1",
      pageNo: params.page || 1,
      idCursor: params.idCursor || -1,
      pageSize: params.pageSize || 100,
    }
  },
  "/hug/comment": (config, params) => {
    config.url = "/api/v2/resource/comments/hug/listener"
    config.neteaseProtocol.protocol = "eapi"
    config.data = hugTarget(params)
  },
  "/resource/like": (config, { type, id, t, threadId: eventThreadId }) => {
    config.url = `/api/resource/${Number(t) === 1 ? "like" : "unlike"}`
    config.neteaseProtocol.protocol = "weapi"
    config.data = { threadId: type === "6" ? eventThreadId : threadId(type, id) }
  },
  "/personal_fm": (config) => {
    config.url = "/api/v1/radio/get"
    config.neteaseProtocol.protocol = "weapi"
  },
  "/fm_trash": (config, { id, time }) => {
    config.url = "/api/radio/trash/add"
    config.neteaseProtocol.protocol = "weapi"
    config.data = { songId: id, alg: "RT", time: time || 25 }
  },
}
