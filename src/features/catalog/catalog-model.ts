import { neteaseAxios as axios } from "@/lib/browser-http"
import { secureMediaUrl, type NeteaseSong } from "@/lib/netease"

export interface CatalogEntry {
  id: number | string
  name: string
  picUrl?: string
  cover?: string
  coverUrl?: string
  coverImgUrl?: string
  imgurl?: string
  img1v1Url?: string
  album?: { name?: string; picUrl?: string }
  artist?: { name?: string }
  creator?: { nickname?: string }
  artistName?: string
  description?: string
  updateFrequency?: string
  trackCount?: number
  subscribed?: boolean
}

export type CatalogKind = "playlist" | "artist" | "album" | "video" | "radio"

export function catalogCover(data: CatalogEntry) {
  return secureMediaUrl(
    data.coverImgUrl ?? data.picUrl ?? data.cover ?? data.coverUrl ?? data.imgurl ?? data.img1v1Url ?? data.album?.picUrl,
  )
}

export function catalogHref(kind: CatalogKind, id: number | string) {
  const query = new URLSearchParams({ id: String(id) })
  if (kind === "video") query.set("type", "mv")
  return `/${kind}?${query}`
}

export async function songDetails(ids: (number | string)[], signal?: AbortSignal) {
  if (!ids.length) return []
  const { data: response } = await axios.post<{ songs?: NeteaseSong[] }>(
    "/song/detail",
    new URLSearchParams({ ids: ids.join(",") }),
    { params: { timestamp: Date.now() }, signal, netease: { checkCode: "catalog" } },
  )
  return response.songs ?? []
}
