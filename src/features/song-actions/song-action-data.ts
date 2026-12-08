import { wyyHref } from "@/lib/music-platform"
import type { PlayerTrack } from "@/features/player/player-context"

export function trackKey(track: PlayerTrack) {
  return `${track.source ?? "netease"}:${track.id}`
}

export function isCatalogTrack(track: PlayerTrack) {
  return track.source == null || track.source === "netease"
}

export function catalogLink(path: string, params: Record<string, string>) {
  return wyyHref(`${path}?${new URLSearchParams(params)}`)
}

export function trackInfo(track: PlayerTrack) {
  return [track.title, track.artists.map(({ name }) => name).join(" / "), track.album?.name]
    .filter(Boolean)
    .join(" — ")
}

export function trackShareUrl(track: PlayerTrack, format: "web" | "mobile") {
  if (track.source === "qq") return `https://y.qq.com/n/ryqq/songDetail/${encodeURIComponent(track.id)}`
  const id = track.commentType === 4 ? track.commentId : track.id
  const resource = track.commentType === 4 ? "program" : "song"
  const prefix = format === "mobile" ? "https://y.music.163.com/m" : "https://music.163.com/#"
  return catalogLink(`${prefix}/${resource}`, { id: id ?? track.id })
}
