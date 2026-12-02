import type { PlayerTrack } from "@/features/player/engine/player"
import { getPreferences } from "@/features/settings/preferences"

type Scalar = string | number | boolean
type NeteaseParams = Record<string, Scalar | readonly (string | number)[] | undefined>

interface RequestOptions {
  signal?: AbortSignal
  noCookie?: boolean
  method?: "GET" | "POST"
  body?: BodyInit
}

const cookieKey = "cookie-MUSIC_U"

export function getNeteaseCookie() {
  const token = globalThis.localStorage?.getItem(cookieKey)
  return token ? `MUSIC_U=${token};os=pc;` : ""
}

export function setNeteaseCookie(cookie?: string | null) {
  if (!cookie?.trim()) {
    globalThis.localStorage?.removeItem(cookieKey)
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
  globalThis.localStorage?.setItem(cookieKey, token)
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

export async function netease<T>(path: string, params: NeteaseParams = {}, options: RequestOptions = {}) {
  const { useRealIP, realIP } = getPreferences()
  const base = (import.meta.env.VITE_API_URL?.trim() || "/api/netease").replace(/\/$/, "")
  const query = new URLSearchParams()

  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) query.set(name, String(value))
  }
  if (useRealIP) {
    if (realIP.trim()) query.set("realIP", realIP.trim())
    else query.set("randomCNIP", "true")
  }
  const noCookie = options.noCookie || params.noCookie === true
  const cookie = !noCookie && !query.has("cookie") && getNeteaseCookie()
  if (cookie) query.set("cookie", cookie)
  const search = query.size ? `?${query}` : ""
  const response = await fetch(`${base}/${path.replace(/^\//, "")}${search}`, {
    method: options.method ?? "GET",
    body: options.body,
    signal: options.signal,
    credentials: noCookie || params.cookie === "" ? "omit" : "include",
  })
  const data: unknown = await response.json().catch((error: unknown) => {
    if (response.ok) throw error
    return null
  })
  if (!response.ok) throw new NeteaseHttpError(response.status, data)
  return data as T
}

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

export function toNeteaseTrack(song: NeteaseSong): PlayerTrack & { catalogQuality?: string } {
  const data = song.simpleSong ?? song.songInfo ?? song.mainSong ?? song.song ?? song
  const album = data.al ?? data.album
  const artists = data.ar ?? data.artists ?? data.artist ?? song.dj?.nickname ?? []
  const cover = data.cover ?? data.picUrl ?? data.coverUrl ?? data.coverImgUrl ?? data.imgurl ?? data.img1v1Url
    ?? (typeof album === "object" ? album.picUrl ?? album.xInfo?.picUrl : undefined)
    ?? song.picUrl ?? song.coverUrl
  const duration = data.dt ?? data.duration
  const best = qualityFields.find((key) => (data[key]?.br ?? 0) > 0)
  const catalogQuality = data.level ?? data.privilege?.playMaxBrLevel ?? data.privilege?.plLevel
    ?? (best ? qualityByField[best] : undefined)
  return {
    id: String(song.mainTrackId ?? data.id),
    title: data.name,
    mvId: data.mv || data.mvid ? String(data.mv || data.mvid) : undefined,
    artists: (Array.isArray(artists) ? artists : [artists]).map(namedEntity).filter((artist) => artist.name),
    album: album ? namedEntity(album) : undefined,
    cover: secureMediaUrl(cover),
    duration: duration === undefined ? undefined : duration / 1000,
    source: "netease",
    catalogQuality,
  }
}

export type NeteaseQuality =
  | "standard" | "higher" | "exhigh" | "lossless" | "hires"
  | "jyeffect" | "sky" | "dolby" | "jymaster" | "jysurround"

interface NeteasePlaybackOptions {
  level?: NeteaseQuality
  signal?: AbortSignal
  allowTrial?: boolean
}

export async function resolveNeteaseUrl(track: PlayerTrack, options: NeteasePlaybackOptions = {}): Promise<string> {
  if (track.url) return track.url

  const { signal, allowTrial = false } = options
  let level = options.level ?? "exhigh"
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
