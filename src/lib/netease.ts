import type { PlayerTrack } from "@/features/player/engine/player"
import { getPreferences } from "@/features/settings/preferences"

import { neteaseAxios as axios } from "./browser-http"
import { effectiveNeteaseQuality, isAiEnhancedQuality, type NeteaseQuality } from "./netease-quality"

export type { NeteaseQuality } from "./netease-quality"

export { getNeteaseCookie, setNeteaseCookie, NeteaseHttpError } from "./netease-session"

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
  fee?: number
  pc?: unknown
  originCoverType?: number
  mark?: number
  no?: number
  trackNumber?: number
  size?: number
  createTime?: number
  publishTime?: number
  lastProgramCreateTime?: number
  scheduledPublishTime?: number
  privilege?: { fee?: number; playMaxBrLevel?: string; plLevel?: string }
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
  const privilege = data.privilege ?? song.privilege
  const explicitQuality = data.level ?? privilege?.playMaxBrLevel ?? privilege?.plLevel
  const mark = data.mark ?? song.mark
  const qualities = [explicitQuality === "jysurround" ? "vivid" : explicitQuality,
    ...qualityFields.filter((key) => (data[key]?.br ?? 0) > 0).map((key) => qualityByField[key])]
    .filter((quality) => quality && quality !== "none")
  const catalogNonAiQuality = qualities.find((quality) => !isAiEnhancedQuality(quality))
  return {
    id: String(song.mainTrackId ?? data.id),
    title: data.name,
    aliases: aliases.length ? [...new Set(aliases)] : undefined,
    mvId: data.mv || data.mvid ? String(data.mv || data.mvid) : undefined,
    fee: privilege?.fee ?? data.fee ?? song.fee,
    cloud: data.pc || song.pc ? true : undefined,
    originCoverType: data.originCoverType ?? song.originCoverType,
    explicit: mark == null ? undefined : (mark & 1048576) !== 0,
    trackNumber: data.trackNumber ?? data.no,
    fileSize: song.size ?? data.size,
    createTime: song.createTime ?? data.createTime ?? song.publishTime ?? data.publishTime,
    updateTime: song.lastProgramCreateTime ?? data.lastProgramCreateTime ?? song.scheduledPublishTime ?? data.scheduledPublishTime,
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
      const { data: { data } } = await axios.get<{ data?: { db?: { br: number }; hr?: { br: number }; sq?: { br: number } } }>(
        "/song/music/detail", { params: { id: track.id }, signal },
      )
      if (!data?.db?.br) level = data?.hr?.br ? "hires" : data?.sq?.br ? "lossless" : "exhigh"
    } catch (error) {
      if (signal?.aborted) throw error
      level = "exhigh"
    }
  }

  const dolby = level === "dolby"
  const { data: response } = await axios.get<{ data?: { id?: EntityId | null; url?: string | null; freeTrialInfo?: unknown }[] }>(
    dolby ? "/song/url" : "/song/url/v1",
    { params: { id: track.id, ...(dolby ? { br: 999000, immerseType: "c51" } : { level }), timestamp: Date.now() }, signal },
  )
  const songs = response.data
  const song = songs?.find(({ id }) => String(id) === track.id)
    ?? (songs?.length === 1 && songs[0]?.id == null ? songs[0] : undefined)
  if (!song?.url) throw new Error("这首歌暂无可用的播放地址")
  if (song.freeTrialInfo != null && !allowTrial) throw new Error("这首歌仅提供试听")

  return song.url.replace(/^http:/, "https:")
    .replace("m804.music.126.net", "m801.music.126.net")
    .replace("m704.music.126.net", "m701.music.126.net")
}
