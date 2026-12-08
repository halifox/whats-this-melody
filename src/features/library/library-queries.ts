import { useQuery } from "@tanstack/react-query"
import { fetchPlaylistTracks, type PlaylistDetail } from "@/features/catalog/playlist-queries"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { secureMediaUrl, toNeteaseTrack, type NeteaseSong } from "@/features/netease/tracks"
import { getNeteaseCookie } from "@/features/netease/session"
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
  size?: number
  programCount?: number
  duration?: number
  playTime?: number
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
  artistName?: string
  trackCount?: number
  programCount?: number
  duration?: number
  description?: string
  ownerId?: string
  privacy?: number
  tags?: string[]
  specialType?: number
  videoType?: number
}

const libraryEndpoints: Record<LibraryKind, { path: string; field: "playlist" | "djRadios" | "data" }> = {
  playlists: { path: "/user/playlist", field: "playlist" },
  albums: { path: "/album/sublist", field: "data" },
  artists: { path: "/artist/sublist", field: "data" },
  videos: { path: "/mv/sublist", field: "data" },
  radios: { path: "/dj/sublist", field: "djRadios" },
}

interface CollectionResponse {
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
    artistName: kind === "playlists" ? item.creator?.nickname : kind === "radios" ? item.dj?.nickname : artist,
    trackCount: item.trackCount ?? item.size,
    programCount: item.programCount,
    duration: item.duration ?? item.playTime,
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
    const { data: result } = await axios.get<CollectionResponse>(path, {
      params: { uid: kind === "playlists" ? uid : undefined, limit, offset, timestamp: Date.now() },
      signal, netease: { noCookie: publicOnly, checkCode: "library" },
    })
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

export function useLibraryCollection(kind: LibraryKind, { enabled = true } = {}) {
  const { profile, mode, canManageLibrary, isRestoring } = useLibrary()
  const uid = profile?.id ?? ""
  return useQuery({
    queryKey: ["library", uid, mode, kind],
    queryFn: ({ signal }) => fetchLibraryCollection(kind, uid, mode === "uid", signal),
    enabled: enabled && Boolean(uid) && !isRestoring && (canManageLibrary || kind === "playlists"),
  })
}

export function useLibraryCollectionCounts() {
  const { profile, mode, canManageLibrary, isRestoring } = useLibrary()
  const counts = useQuery({
    queryKey: ["library", profile?.id, mode, "profile-counts"],
    queryFn: ({ signal }) => axios.get<{
      createdPlaylistCount?: number; subPlaylistCount?: number; albumCount?: number;
      artistCount?: number; mvCount?: number; djRadioCount?: number
    }>("/user/subcount", {
      params: { timestamp: Date.now() }, signal, netease: { checkCode: "library" },
    }).then(({ data }) => data),
    enabled: Boolean(profile) && canManageLibrary && !isRestoring,
    staleTime: 60_000,
  })
  const data = counts.data
  const albums = useLibraryCollection("albums", { enabled: !counts.isPending && data?.albumCount == null })
  return {
    playlists: data?.createdPlaylistCount === undefined && data?.subPlaylistCount === undefined
      ? undefined : (data.createdPlaylistCount ?? 0) + (data.subPlaylistCount ?? 0),
    albums: data?.albumCount ?? albums.data?.length,
    artists: data?.artistCount,
    videos: data?.mvCount,
    radios: data?.djRadioCount,
  }
}

export async function fetchLikedSongs(
  playlistId: string, signal?: AbortSignal, publicOnly = false, capturedCookie?: string,
) {
  const cookie = publicOnly ? "" : capturedCookie ?? getNeteaseCookie()
  const options = { signal, cookie, checkCode: "library" } as const
  const { data } = await axios.get<{ playlist?: PlaylistDetail } | null>("/playlist/detail", {
    params: { id: playlistId, cookie, timestamp: Date.now() },
    signal, netease: { checkCode: "library" },
  })
  const playlist = data?.playlist
  if (!playlist) return []
  const songs = await fetchPlaylistTracks(playlist, options)
  const tracks = new Map<string, ReturnType<typeof toNeteaseTrack>>()
  for (const song of songs) {
    const track = toNeteaseTrack(song)
    if (!tracks.has(track.id)) tracks.set(track.id, { ...track, playlistId })
  }
  return [...tracks.values()]
}

export async function fetchDailySongs(signal?: AbortSignal) {
  const { data: { data } } = await axios.get<{ data?: { dailySongs?: NeteaseSong[] } }>("/recommend/songs", {
    params: { timestamp: Date.now() }, signal, netease: { checkCode: "library" },
  })
  return (data?.dailySongs ?? []).map(toNeteaseTrack)
}

interface CloudSong extends NeteaseSong {
  songId?: number | string
  songName?: string
  fileName?: string
  fileSize?: number | string
  addTime?: number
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
    const { data: response } = await axios.get<{
      data?: CloudSong[]; hasMore?: boolean; count?: number; size?: string | number; maxSize?: string | number
    }>("/user/cloud", {
      params: { offset, limit, timestamp: Date.now() }, signal, netease: { checkCode: "library" },
    })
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
      const fileSize = Number(song.fileSize ?? track.fileSize)
      tracks.push({
        ...track, cloud: true, fileName: song.fileName,
        fileSize: Number.isFinite(fileSize) && fileSize >= 0 ? fileSize : undefined,
        createTime: song.addTime ?? track.createTime,
      })
    }
    if (!(response.hasMore ?? offset + limit < count) || tracks.length === previousSize) return { tracks, count, size, maxSize }
  }
}

export async function fetchHeartbeatTracks(seedId: string, playlistId: string, signal?: AbortSignal, cookie?: string) {
  const { data: { data } } = await axios.get<{ data?: NeteaseSong[] }>("/playmode/intelligence/list", {
    params: { id: seedId, pid: playlistId, cookie, timestamp: Date.now() },
    signal, netease: { checkCode: "library" },
  })
  return (data ?? []).map(toNeteaseTrack)
}
