import { useQuery } from "@tanstack/react-query"
import { netease, secureMediaUrl, toNeteaseTrack, type NeteaseSong } from "@/lib/netease"
import { useLibrary } from "./library-context"

export type LibraryKind = "playlists" | "albums" | "artists" | "videos" | "radios"

export const libraryLabels: Record<LibraryKind, string> = {
  playlists: "歌单", albums: "专辑", artists: "歌手", videos: "视频", radios: "播客",
}

interface RemoteItem {
  id?: string | number
  vid?: string | number
  name?: string
  title?: string
  coverImgUrl?: string
  picUrl?: string
  img1v1Url?: string
  coverUrl?: string
  creator?: { userId?: string | number; nickname?: string }
  artist?: { name?: string }
  artists?: { name?: string }[]
  dj?: { nickname?: string }
  trackCount?: number
  programCount?: number
  description?: string | null
  desc?: string
  tags?: string[]
  privacy?: number
  type?: number
  specialType?: number
}

export interface LibraryItem {
  id: string
  name: string
  image?: string
  detail?: string
  description?: string
  ownerId?: string
  privacy?: number
  tags?: string[]
  specialType?: number
  videoType?: number
}

interface ServiceResponse {
  code?: number
  message?: string
  msg?: string
  status?: number
  body?: { code?: number; message?: string; msg?: string }
}

export function checkLibraryResult(result: ServiceResponse) {
  const code = result.body?.code ?? result.code ?? result.status ?? 200
  if (code !== 200) throw new Error(result.body?.message || result.body?.msg || result.message || result.msg || `操作失败（${code}）`)
}

export type LibraryParams = Parameters<typeof netease>[1]

export async function libraryRequest<T extends ServiceResponse = ServiceResponse>(
  path: string, params: LibraryParams = {}, options?: Parameters<typeof netease>[2],
) {
  const result = await netease<T>(path, { ...params, timestamp: Date.now() }, options)
  checkLibraryResult(result)
  return result
}

const libraryEndpoints: Record<LibraryKind, { path: string; field: "playlist" | "djRadios" | "data" }> = {
  playlists: { path: "/user/playlist", field: "playlist" },
  albums: { path: "/album/sublist", field: "data" },
  artists: { path: "/artist/sublist", field: "data" },
  videos: { path: "/mv/sublist", field: "data" },
  radios: { path: "/dj/sublist", field: "djRadios" },
}

interface CollectionResponse extends ServiceResponse {
  playlist?: RemoteItem[]
  data?: RemoteItem[]
  djRadios?: RemoteItem[]
  more?: boolean
  hasMore?: boolean
}

function normalizeItem(item: RemoteItem, kind: LibraryKind): LibraryItem {
  const artist = item.artists?.map((entry) => entry.name).join(" / ") ?? item.artist?.name
  return {
    id: String(item.id ?? item.vid),
    name: item.name ?? item.title ?? "未知",
    image: secureMediaUrl(item.coverImgUrl ?? item.picUrl ?? item.img1v1Url ?? item.coverUrl),
    detail: kind === "playlists" ? `${item.trackCount ?? 0} 首 · ${item.creator?.nickname ?? ""}`
      : kind === "radios" ? `${item.programCount ?? 0} 期 · ${item.dj?.nickname ?? ""}` : artist,
    ownerId: item.creator?.userId == null ? undefined : String(item.creator.userId),
    description: item.description ?? item.desc,
    privacy: item.privacy,
    tags: item.tags,
    specialType: item.specialType,
    videoType: item.type,
  }
}

export async function fetchLibraryCollection(kind: LibraryKind, uid: string, publicOnly: boolean, signal?: AbortSignal) {
  const { path, field } = libraryEndpoints[kind]
  const items = new Map<string, LibraryItem>()
  const limit = publicOnly ? 30 : 50
  for (let offset = 0; ; offset += limit) {
    const result = await libraryRequest<CollectionResponse>(path, {
      uid: kind === "playlists" ? uid : undefined, limit, offset,
    }, { signal, noCookie: publicOnly })
    const page = result[field] ?? []
    const previousSize = items.size
    for (const data of page) {
      if (data.id == null && data.vid == null) continue
      const item = normalizeItem(data, kind)
      items.set(item.id, item)
    }
    if (publicOnly || items.size === previousSize || (result.more ?? result.hasMore ?? page.length >= limit) === false) break
  }
  return [...items.values()]
}

export function useLibraryCollection(kind: LibraryKind) {
  const { profile, mode, canManageLibrary, isRestoring } = useLibrary()
  const uid = profile?.id ?? ""
  return useQuery({
    queryKey: ["library", uid, mode, kind],
    queryFn: ({ signal }) => fetchLibraryCollection(kind, uid, mode === "uid", signal),
    enabled: Boolean(uid) && !isRestoring && (canManageLibrary || kind === "playlists"),
  })
}

export async function fetchLikedSongs(playlistId: string, signal?: AbortSignal, publicOnly = false) {
  const tracks: ReturnType<typeof toNeteaseTrack>[] = []
  const unique = new Set<string>()
  const limit = 500
  for (let offset = 0; ; offset += limit) {
    const { songs = [] } = await libraryRequest<ServiceResponse & { songs?: NeteaseSong[] }>(
      "/playlist/track/all", { id: playlistId, offset, limit }, { signal, noCookie: publicOnly },
    )
    const count = tracks.length
    for (const song of songs) {
      const track = toNeteaseTrack(song)
      if (unique.has(track.id)) continue
      unique.add(track.id)
      tracks.push({ ...track, playlistId })
    }
    if (songs.length < limit || tracks.length === count) return tracks
  }
}

export async function fetchDailySongs(signal?: AbortSignal) {
  const { data } = await libraryRequest<ServiceResponse & { data?: { dailySongs?: NeteaseSong[] } }>(
    "/recommend/songs", {}, { signal },
  )
  return (data?.dailySongs ?? []).map(toNeteaseTrack)
}

interface CloudSong extends NeteaseSong {
  songId?: number | string
  songName?: string
  fileName?: string
  artist?: string
  album?: string
}

export async function fetchCloudSongs(signal?: AbortSignal) {
  const tracks: ReturnType<typeof toNeteaseTrack>[] = []
  const unique = new Set<string>()
  const limit = 500
  let size = 0
  let maxSize = 0
  let count = 0
  for (let offset = 0; ; offset += limit) {
    const response = await libraryRequest<ServiceResponse & {
      data?: CloudSong[]; hasMore?: boolean; count?: number; size?: string | number; maxSize?: string | number
    }>("/user/cloud", { offset, limit }, { signal })
    const previousSize = tracks.length
    size = Number(response.size ?? size)
    maxSize = Number(response.maxSize ?? maxSize)
    count = response.count ?? count
    for (const song of response.data ?? []) {
      const id = String(song.simpleSong?.id ?? song.songId ?? song.id)
      if (unique.has(id)) continue
      unique.add(id)
      const track = toNeteaseTrack({
        ...song, id, name: song.songName || song.name || song.fileName || "未知歌曲", mainTrackId: id,
      })
      if (song.songName && !track.title) track.title = song.songName
      if (song.artist && !track.artists.length) track.artists = [{ name: song.artist }]
      if (song.album && !track.album?.name) track.album = { name: song.album }
      tracks.push(track)
    }
    if (!(response.hasMore ?? offset + limit < count) || tracks.length === previousSize) return { tracks, count, size, maxSize }
  }
}

export async function fetchHeartbeatTracks(seedId: string, playlistId: string, signal?: AbortSignal, cookie?: string) {
  const { data } = await libraryRequest<ServiceResponse & { data?: NeteaseSong[] }>(
    "/playmode/intelligence/list", { id: seedId, pid: playlistId, cookie }, { signal },
  )
  return (data ?? []).map(toNeteaseTrack)
}
