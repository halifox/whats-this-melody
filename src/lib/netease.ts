import type { PlayerTrack } from "@/features/player/engine/player"
import { getPreferences } from "@/features/settings/preferences"

import { effectiveNeteaseQuality, isAiEnhancedQuality, type NeteaseQuality } from "./netease-quality"

export type { NeteaseQuality } from "./netease-quality"

type Scalar = string | number | boolean
type NeteaseParams = Record<string, Scalar | readonly (string | number)[] | undefined>

interface RequestOptions {
  signal?: AbortSignal
  noCookie?: boolean
  method?: "GET" | "POST"
  body?: BodyInit
  checkCode?: boolean
}

let activeCookie = ""

export function getNeteaseCookie() {
  return activeCookie
}

export function setNeteaseCookie(cookie?: string | null) {
  if (!cookie?.trim()) {
    activeCookie = ""
    return
  }

  const raw = cookie.trim()
  let decoded = raw
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    // A platform cookie may contain a literal percent sign.
  }
  const token = /(?:^|;\s*)MUSIC_U=([^;]+)(?:;|$)/.exec(decoded)?.[1]
    ?? (/^[^;=]+$/.test(raw) ? raw : undefined)
  if (!token) throw new Error("网易云音乐会话缺少 MUSIC_U")
  activeCookie = `MUSIC_U=${token};os=pc;`
}

export class NeteaseHttpError extends Error {
  readonly status: number
  readonly data: unknown

  constructor(status: number, data: unknown) {
    const message = typeof data === "object" && data !== null && "message" in data && typeof data.message === "string"
      ? data.message
      : `网易云音乐请求失败 (${status})`
    super(message)
    this.name = "NeteaseHttpError"
    this.status = status
    this.data = data
  }
}

function authenticatedBody(body: BodyInit | undefined, cookie: string) {
  if (body instanceof FormData) {
    const form = new FormData()
    body.forEach((value, key) => form.append(key, value))
    form.set("cookie", cookie)
    return form
  }

  if (body === undefined || body instanceof URLSearchParams) {
    const form = new URLSearchParams(body)
    form.set("cookie", cookie)
    return form
  }

  throw new Error("网易云音乐账号请求需要表单数据")
}

export async function netease<T>(path: string, params: NeteaseParams = {}, options: RequestOptions = {}) {
  const { useRealIP, realIP } = getPreferences()
  const base = (import.meta.env.VITE_API_URL?.trim() || "/api/netease").replace(/\/$/, "")
  const query = new URLSearchParams()
  const { cookie: explicitCookie, ...requestParams } = params

  for (const [name, value] of Object.entries(requestParams)) {
    if (value !== undefined) query.set(name, String(value))
  }
  if (useRealIP) {
    if (realIP.trim()) query.set("realIP", realIP.trim())
    else query.set("randomCNIP", "true")
  }

  const noCookie = options.noCookie || requestParams.noCookie === true
  const cookie = typeof explicitCookie === "string" ? explicitCookie : noCookie ? "" : getNeteaseCookie()
  const body = cookie ? authenticatedBody(options.body, cookie) : options.body
  let headers: HeadersInit | undefined
  if (cookie) {
    const origin = globalThis.location?.origin ?? "http://localhost"
    const crossOrigin = new URL(base, origin).origin !== origin

    // The API cache keys on the URL and browser cookie header, with a bypass header for same-origin requests.
    if (crossOrigin) {
      query.set("_request", Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, "0")).join(""))
    } else {
      headers = { "x-apicache-bypass": "true" }
    }
  }
  const search = query.size ? `?${query}` : ""
  const deadline = AbortSignal.timeout(15000)
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline
  const response = await fetch(`${base}/${path.replace(/^\//, "")}${search}`, {
    method: cookie ? "POST" : options.method ?? "GET",
    body,
    signal,
    credentials: "omit",
    headers,
  })
  const data: unknown = await response.json().catch((error: unknown) => {
    if (response.ok) throw error
    return null
  })
  if (!response.ok) throw new NeteaseHttpError(response.status, data)
  if (options.checkCode && typeof data === "object" && data !== null && "code" in data && typeof data.code === "number" && data.code !== 0 && data.code !== 200) {
    throw new NeteaseHttpError(data.code, data)
  }
  return data as T
}

export const catalogRequest: typeof netease = (path, params, options) => netease(path, params, { ...options, checkCode: true })

type EntityId = number | string
type Artist = string | { id?: EntityId; name?: string }
type Album = string | { id?: EntityId; name?: string; picUrl?: string; xInfo?: { picUrl?: string } }

export interface NeteaseSong {
  id: EntityId
  name: string
  ar?: Artist[]
  artist?: Artist | Artist[]
  artists?: Artist[]
  al?: Album
  album?: Album
  alia?: string | string[]
  alias?: string | string[]
  transNames?: string[]
  tns?: string[]
  mv?: EntityId
  mvid?: EntityId
  level?: string
  privilege?: { playMaxBrLevel?: string; plLevel?: string }
  jm?: { br: number }
  db?: { br: number }
  sk?: { br: number }
  je?: { br: number }
  hr?: { br: number }
  sq?: { br: number }
  h?: { br: number }
  m?: { br: number }
  l?: { br: number }
  dt?: number
  duration?: number
  cover?: string
  picUrl?: string
  coverUrl?: string
  coverImgUrl?: string
  imgurl?: string
  img1v1Url?: string
  simpleSong?: NeteaseSong
  songInfo?: NeteaseSong
  mainSong?: NeteaseSong
  song?: NeteaseSong
  mainTrackId?: EntityId
  dj?: { brand?: string; nickname?: string }
}

export function secureMediaUrl(url?: string) {
  return url?.replace(/^http:\/\//, "https://")
}

function namedEntity(entity: Artist | Album) {
  return typeof entity === "string"
    ? { name: entity }
    : { name: entity.name ?? "", id: entity.id == null ? undefined : String(entity.id) }
}

const qualityByField = {
  jm: "jymaster", db: "dolby", sk: "sky", je: "jyeffect", hr: "hires",
  sq: "lossless", h: "exhigh", m: "higher", l: "standard",
} as const
const qualityFields = Object.keys(qualityByField) as (keyof typeof qualityByField)[]

export function toNeteaseTrack(song: NeteaseSong): PlayerTrack & { catalogQuality?: string; catalogNonAiQuality?: string } {
  const data = song.simpleSong ?? song.songInfo ?? song.mainSong ?? song.song ?? song
  const album = data.al ?? data.album
  const artists = data.ar ?? data.artists ?? data.artist ?? song.dj?.nickname ?? []
  const cover = data.cover ?? data.picUrl ?? data.coverUrl ?? data.coverImgUrl ?? data.imgurl ?? data.img1v1Url
    ?? (typeof album === "object" ? album.picUrl ?? album.xInfo?.picUrl : undefined)
    ?? song.picUrl ?? song.coverUrl
  const duration = data.dt ?? data.duration
  const aliases = [data.alia, data.alias, data.transNames, data.tns].flat()
    .filter((alias) => typeof alias === "string")
    .map((alias) => alias.trim())
    .filter(Boolean)
  const explicitQuality = data.level ?? data.privilege?.playMaxBrLevel ?? data.privilege?.plLevel
  const qualities = [explicitQuality === "jysurround" ? "vivid" : explicitQuality,
    ...qualityFields.filter((key) => (data[key]?.br ?? 0) > 0).map((key) => qualityByField[key])]
    .filter((quality) => quality && quality !== "none")
  const catalogNonAiQuality = qualities.find((quality) => !isAiEnhancedQuality(quality))
  return {
    id: String(song.mainTrackId ?? data.id),
    title: data.name,
    aliases: aliases.length ? [...new Set(aliases)] : undefined,
    mvId: data.mv || data.mvid ? String(data.mv || data.mvid) : undefined,
    artists: (Array.isArray(artists) ? artists : [artists]).map(namedEntity).filter((artist) => artist.name),
    album: album ? namedEntity(album) : undefined,
    cover: secureMediaUrl(cover),
    duration: duration === undefined ? undefined : duration / 1000,
    source: "netease",
    catalogQuality: qualities[0],
    catalogNonAiQuality,
  }
}

interface NeteasePlaybackOptions {
  level?: NeteaseQuality
  signal?: AbortSignal
  allowTrial?: boolean
  disableAiAudio?: boolean
}

export async function resolveNeteaseUrl(track: PlayerTrack, options: NeteasePlaybackOptions = {}): Promise<string> {
  if (track.url) return track.url

  const { signal, allowTrial = false } = options
  let level = effectiveNeteaseQuality(options.level ?? "exhigh", options.disableAiAudio ?? getPreferences().disableAiAudio)
  if (level === "dolby") {
    try {
      const { data } = await netease<{ data?: { db?: { br: number }; hr?: { br: number }; sq?: { br: number } } }>(
        "/song/music/detail", { id: track.id }, { signal },
      )
      if (!data?.db?.br) level = data?.hr?.br ? "hires" : data?.sq?.br ? "lossless" : "exhigh"
    } catch (error) {
      if (signal?.aborted) throw error
      level = "exhigh"
    }
  }

  const dolby = level === "dolby"
  const response = await netease<{ data?: { url?: string | null; freeTrialInfo?: unknown }[] }>(
    dolby ? "/song/url" : "/song/url/v1",
    { id: track.id, ...(dolby ? { br: 999000, immerseType: "c51" } : { level }), timestamp: Date.now() },
    { signal },
  )
  const song = response.data?.[0]
  if (!song?.url) throw new Error("这首歌暂无可用的播放地址")
  if (song.freeTrialInfo != null && !allowTrial) throw new Error("这首歌仅提供试听")

  return song.url.replace(/^http:/, "https:")
    .replace("m804.music.126.net", "m801.music.126.net")
    .replace("m704.music.126.net", "m701.music.126.net")
}
