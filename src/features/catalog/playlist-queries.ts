import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import type { NeteaseSong } from "@/features/netease/tracks"
import type { CatalogEntry } from "./catalog-model"

export interface PlaylistDetail extends CatalogEntry {
  creator?: { nickname?: string; userId?: string | number }
  userId?: string | number
  createTime?: number
  updateTime?: number
  tags?: string[]
  privacy?: number
  tracks?: NeteaseSong[]
  trackIds?: { id: number | string }[]
}

interface PlaylistRequestOptions {
  signal?: AbortSignal
  cookie: string
  checkCode: "catalog" | "library"
}

export async function fetchPlaylistTracks(
  playlist: PlaylistDetail,
  { signal, cookie, checkCode }: PlaylistRequestOptions,
) {
  const embedded = Array.isArray(playlist.tracks) ? playlist.tracks : []
  const trackIds = playlist.trackIds
  if (!Array.isArray(trackIds) || !trackIds.length) return embedded

  const known = new Map(embedded.map((song) => [String(song.id), song]))
  const orderedIds = trackIds.map(({ id }) => String(id))
  const missing = [...new Set(orderedIds.filter((id) => !known.has(id) && /^(?:0|[1-9]\d*)$/.test(id)))]
  const limit = 500

  for (let offset = 0; offset < missing.length; offset += limit) {
    const { data } = await axios.post<{
      songs?: NeteaseSong[]
      privileges?: (NonNullable<NeteaseSong["privilege"]> & { id: NeteaseSong["id"] })[]
    } | null>(
      "/song/detail",
      new URLSearchParams({ ids: missing.slice(offset, offset + limit).join(",") }),
      { params: { cookie, timestamp: Date.now() }, signal, netease: { checkCode } },
    )
    const privileges = new Map(data?.privileges?.map((privilege) => [String(privilege.id), privilege]))
    for (const song of data?.songs ?? []) {
      const id = String(song.id)
      known.set(id, { ...song, privilege: song.privilege ?? privileges.get(id) })
    }
  }

  const songs = orderedIds.flatMap((id) => {
    const song = known.get(id)
    return song ? [song] : []
  })
  if ((playlist.trackCount ?? trackIds.length) > trackIds.length) {
    const ids = new Set(orderedIds)
    songs.push(...embedded.filter((song) => !ids.has(String(song.id))))
  }
  return songs
}
