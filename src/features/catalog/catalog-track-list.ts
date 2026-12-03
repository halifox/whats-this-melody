import Fuse from "fuse.js"

import type { PlayerTrack } from "@/features/player/engine/player"

export const trackSortFields = {
  default: "默认顺序",
  title: "标题",
  artist: "歌手",
  album: "专辑",
  trackNumber: "曲目序号",
  fileName: "文件名",
  duration: "时长",
  fileSize: "大小",
  createTime: "添加时间",
  updateTime: "更改时间",
} as const

export type TrackSortField = keyof typeof trackSortFields
export type TrackSortOrder = "asc" | "desc"

const collator = new Intl.Collator("zh-CN", { numeric: true })

function sortValue(track: PlayerTrack, field: Exclude<TrackSortField, "default">) {
  if (field === "artist") return track.artists[0]?.name
  if (field === "album") return track.album?.name
  return track[field]
}

export function availableTrackSortFields(tracks: PlayerTrack[]) {
  return (Object.keys(trackSortFields) as TrackSortField[])
    .filter((field) => field === "default" || tracks.some((track) => sortValue(track, field) !== undefined))
}

export function sortCatalogTracks(tracks: PlayerTrack[], field: TrackSortField, order: TrackSortOrder) {
  if (field === "default") return tracks

  return [...tracks].sort((left, right) => {
    const a = sortValue(left, field)
    const b = sortValue(right, field)
    const comparison = typeof a === "number" || typeof b === "number"
      ? Number(a ?? 0) - Number(b ?? 0)
      : collator.compare(a ?? "", b ?? "")
    return order === "asc" ? comparison : -comparison
  })
}

export function createTrackSearch(tracks: PlayerTrack[]) {
  return new Fuse(tracks, {
    keys: [
      { name: "title", weight: 0.5 },
      { name: "aliases", weight: 0.2 },
      { name: "artists.name", weight: 0.15 },
      { name: "album.name", weight: 0.1 },
    ],
    threshold: 0.35,
    ignoreLocation: true,
  })
}

export function filterCatalogTracks(tracks: PlayerTrack[], index: ReturnType<typeof createTrackSearch>, keyword: string) {
  if (!keyword) return tracks

  const normalized = keyword.toLocaleLowerCase()
  const fuzzyMatches = new Set(index.search(keyword).map(({ item }) => item))
  return tracks.filter((track) => fuzzyMatches.has(track)
    || [track.title, track.album?.name, ...track.aliases ?? [], ...track.artists.map(({ name }) => name)]
      .some((value) => value?.toLocaleLowerCase().includes(normalized)))
}

export function trackListLabel(value: string, hideBracketedContent: boolean) {
  return hideBracketedContent ? value.replace(/[（(][^）)]*[）)]/g, "").trim() : value
}

const byteFormatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

export function formatTrackFileSize(bytes: number) {
  const units = ["B", "KiB", "MiB", "GiB"]
  let unit = 0
  while (bytes >= 1024 && unit < units.length - 1) {
    bytes /= 1024
    unit += 1
  }
  return `${byteFormatter.format(bytes)} ${units[unit]}`
}
