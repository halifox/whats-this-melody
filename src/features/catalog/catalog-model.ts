import { secureMediaUrl } from "@/features/netease/tracks"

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
  artists?: { name?: string }[]
  creator?: { nickname?: string; name?: string; userName?: string }
  dj?: { nickname?: string }
  artistName?: string
  description?: string
  desc?: string
  updateFrequency?: string
  playCount?: number
  playTime?: number
  duration?: number
  programCount?: number
  trackCount?: number
  size?: number
  createTime?: number
  publishTime?: number
  subscribed?: boolean
}

export type CatalogKind = "playlist" | "artist" | "album" | "video" | "radio"

export function catalogCover(data: CatalogEntry) {
  return secureMediaUrl(
    data.coverImgUrl ?? data.picUrl ?? data.cover ?? data.coverUrl ?? data.imgurl ?? data.img1v1Url ?? data.album?.picUrl,
  )
}

export function catalogHref(kind: CatalogKind, id: number | string, source?: string) {
  const query = new URLSearchParams({ id: String(id) })
  if (kind === "video") query.set("type", "mv")
  return source === "qq" ? `/qq/${kind === "video" ? "mv" : kind}?${query}` : `/wyy/${kind === "artist" ? "artist/songs" : kind}?${query}`
}
