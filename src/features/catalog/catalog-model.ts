import { catalogRequest, secureMediaUrl, type NeteaseSong } from "@/lib/netease"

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
  const response = await catalogRequest<{ songs?: NeteaseSong[] }>(
    "/song/detail", { timestamp: Date.now() }, { method: "POST", body: new URLSearchParams({ ids: ids.join(",") }), signal },
  )
  return response.songs ?? []
}
