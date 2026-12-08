import type { CatalogEntry, CatalogKind } from "@/features/catalog/catalog-model"
import type { PlayerTrack } from "@/features/player/player-context"

export type QqData = Record<string, unknown>
type Params = Record<string, string | number | undefined>

export function record(value: unknown): QqData {
  return value && typeof value === "object" && !Array.isArray(value) ? value as QqData : {}
}

export function rows(value: unknown): QqData[] {
  return Array.isArray(value) ? value.map(record) : []
}

export function field(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim()
    if (typeof value === "number" && Number.isFinite(value)) return String(value)
  }
  return ""
}

export class QqError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export async function qqRequest(path: string, params: Params = {}, signal?: AbortSignal, body?: QqData) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value))
  }
  const { requestQqMusic } = await import("@/features/qq/protocol/request")
  const response = await requestQqMusic(path, query, signal, body)
  const result = record(response.body)
  const code = result.code ?? record(result.response).code
  const ok = response.status >= 200 && response.status < 300
  if (!ok || (typeof code === "number" && ![0, 200, 800, 801, 802, 803].includes(code))) {
    const message = response.status === 401 ? "请先登录 QQ 音乐" :
      response.status === 501 ? "当前部署尚未启用 QQ 音乐账号服务" : field(result.message, record(result.response).message)
    throw new QqError(message || "QQ 音乐暂时无法返回数据", ok ? Number(code) : response.status)
  }
  return result
}

function mediaUrl(value: string) {
  const url = value.replace(/^\/\//, "https://").replace(/^http:\/\//, "https://")
  return url.startsWith("https://") ? url : undefined
}

function image(type: string, mid: string) {
  return /^[\w-]+$/.test(mid) ? `https://y.gtimg.cn/music/photo_new/${type}R300x300M000${mid}.jpg` : undefined
}

export function qqTrack(item: QqData): PlayerTrack | undefined {
  const wrapped = record(item.track ?? item.Track ?? item.musicData ?? item.songInfo ?? item.songinfo)
  const song = Object.keys(wrapped).length ? wrapped : item
  const id = field(song.mid, song.songmid, song.songMid)
  const title = field(song.title, song.name, song.songname, song.songName)
  if (!/^[a-z0-9]{14}$/i.test(id) || !title) return
  const album = record(song.album)
  const albumId = field(album.mid, song.albummid)
  const albumName = field(album.name, album.title, song.albumname)
  const duration = Number(song.interval ?? song.duration)
  const numericId = Number(song.id ?? song.songid ?? song.songId)
  const file = record(song.file)
  const mediaId = field(file.media_mid, song.media_mid)
  const qualityId = Number(file.size_flac) > 0 ? "flac" : Number(file.size_320mp3) > 0 ? "320" : Number(file.size_128mp3) > 0 ? "128" : undefined
  const quality = qqQualities.find(({ id }) => id === qualityId)?.label
  return {
    id, title, source: "qq",
    artists: rows(song.singer ?? song.singers ?? song.artists).map((artist) => ({
      id: field(artist.mid, artist.singer_mid, artist.singerMid) || undefined,
      name: field(artist.name, artist.title, artist.singer_name, artist.singerName),
    })).filter(({ name }) => name),
    album: albumName ? { id: albumId || undefined, name: albumName } : undefined,
    cover: mediaUrl(field(song.cover, song.coverUrl, album.pic, album.picUrl)) ?? image("T002", albumId),
    duration: duration > 0 ? duration : undefined,
    catalogQuality: quality,
    catalogNonAiQuality: quality,
    mvId: field(record(song.mv).vid, song.vid, song.vid_id) || undefined,
    qqSongId: Number.isSafeInteger(numericId) && numericId > 0 ? numericId : undefined,
    qqMediaId: /^[a-z0-9]{14}$/i.test(mediaId) ? mediaId : undefined,
  }
}

export function qqTracks(value: unknown) {
  const unique = new Map<string, PlayerTrack>()
  for (const item of rows(value)) {
    const track = qqTrack(item)
    if (track && !unique.has(track.id)) unique.set(track.id, track)
  }
  return [...unique.values()]
}

export function qqEntry(kind: CatalogKind, item: QqData): (CatalogEntry & { id: string }) | undefined {
  const id = kind === "playlist" ? field(item.tid, item.dissid, item.content_id, item.contentId, item.id, item.topId) :
    field(item.mid, item.albumMID, item.albumMid, item.album_mid, item.albummid, item.singerMid, item.singerMID, item.singer_mid, item.vid, item.id)
  const name = field(item.title, item.name, item.dissname, item.diss_name, item.dirName, item.dir_name, item.albumName, item.album_name, item.albumname, item.singerName, item.singer_name, item.topTitle)
  if (!id || !name) return
  const creator = record(item.creator)
  const cover = field(item.coverUrl, item.cover_url, item.cover, item.pic, item.picUrl, item.photo, item.imgurl, item.logo, item.picurl, item.singerPic, item.frontPicUrl, item.headPic, item.headPicUrl)
  return {
    id, name,
    picUrl: mediaUrl(cover) ?? (kind === "artist" ? image("T001", id) : kind === "album" ? image("T002", id) : undefined),
    description: field(item.desc, item.description, item.intro) || undefined,
    artistName: field(item.singerName, item.singer_name, item.singername, creator.nick, creator.nickname, creator.name)
      || rows(item.singer ?? item.singers).map((singer) => field(singer.name)).filter(Boolean).join(" / ") || undefined,
    trackCount: Number(item.songNum ?? item.songCount ?? item.song_cnt ?? item.songnum ?? item.song_num ?? item.trackCount ?? item.totalNum) || undefined,
  }
}

export function qqEntries(kind: CatalogKind, value: unknown) {
  const entries = rows(value).map((item) => qqEntry(kind, item)).filter((item) => item !== undefined)
  return [...new Map(entries.map((item) => [item.id, item])).values()]
}

export function qqDetailPath(kind: CatalogKind | "toplist", id: string | number) {
  const section = kind === "video" ? "mv" : kind
  return `/qq/${section}?${new URLSearchParams({ id: String(id) })}`
}

export const qqQualities = [
  { id: "128", label: "标准音质 · MP3 128K" },
  { id: "320", label: "高品质 · MP3 320K" },
  { id: "flac", label: "无损 · FLAC" },
  { id: "best", label: "最高可用音质" },
] as const
export type QqQuality = (typeof qqQualities)[number]["id"]
const qualityKey = "music.qq.quality"
let qqQuality: QqQuality | undefined
const qualityListeners = new Set<() => void>()
export function subscribeQqQuality(listener: () => void) {
  qualityListeners.add(listener)
  return () => { qualityListeners.delete(listener) }
}
export function getQqQuality(): QqQuality {
  if (qqQuality) return qqQuality
  try {
    const saved = window.localStorage.getItem(qualityKey)
    return qqQualities.find(({ id }) => saved === id)?.id ?? "128"
  } catch {
    return "128"
  }
}
export function setQqQuality(quality: QqQuality) {
  qqQuality = quality
  try { window.localStorage.setItem(qualityKey, quality) } catch { /* Use the current choice for this page. */ }
  qualityListeners.forEach((listener) => listener())
}

const playbackFormats = new Map<string, string>()
export function getQqPlaybackFormat(mid?: string) {
  return mid ? playbackFormats.get(mid) : undefined
}

export async function resolveQqPlayback(track: PlayerTrack, quality: QqQuality, signal?: AbortSignal) {
  const result = await qqRequest(`getMusicPlay/${encodeURIComponent(track.id)}`, {
    quality, mediaId: track.qqMediaId,
  }, signal)
  const entry = record(record(record(result.data).playUrl)[track.id])
  const source = record(entry.source)
  const url = mediaUrl(field(entry.url))
  if (!url || entry.error === true || source.kind === "preview") {
    const hint = field(record(record(entry.restriction).hint).key)
    if (hint.includes("quality-file-unavailable")) throw new Error("QQ 音乐未提供所选音质，请切换音质后重试")
    if (source.kind === "preview") throw new Error("QQ 音乐仅返回试听音源")
    if (hint === "playback.maybe-membership") throw new Error("这首歌的完整音源可能需要 QQ 音乐会员")
    if (hint === "playback.maybe-region-restricted") throw new Error("这首歌可能在当前地区不可播放")
    if (quality === "flac" || quality === "320") throw new Error("QQ 音乐未提供这首歌的所选音质")
    throw new Error("QQ 音乐未返回这首歌的完整播放地址")
  }
  const format = field(source.codec).toUpperCase() || new URL(url).pathname.split(".").at(-1)?.toUpperCase()
  return { url, format }
}

export function setQqPlaybackFormat(mid: string, format?: string) {
  if (format && ["FLAC", "MP3", "M4A", "AAC", "APE", "OGG"].includes(format)) {
    if (playbackFormats.size >= 100) playbackFormats.delete(playbackFormats.keys().next().value!)
    playbackFormats.set(mid, format)
  } else {
    playbackFormats.delete(mid)
  }
}

export async function resolveQqUrl(track: PlayerTrack, signal?: AbortSignal) {
  const { url, format } = await resolveQqPlayback(track, getQqQuality(), signal)
  if (!signal?.aborted) setQqPlaybackFormat(track.id, format)
  return url
}

export async function getQqLyrics(mid: string, signal?: AbortSignal) {
  const result = record((await qqRequest("getLyric", { songmid: mid, trans: 1 }, signal)).response)
  const translation = field(result.trans)
  let translated = translation
  if (translation && !translation.includes("[")) {
    try { translated = new TextDecoder().decode(Uint8Array.from(atob(translation), (char) => char.charCodeAt(0))) }
    catch { translated = "" }
  }
  return { lrc: { lyric: field(result.lyric) }, tlyric: { lyric: translated } }
}
