import type { PlayerTrack } from "@/features/player/player-context"

export function trackKey(track: PlayerTrack) {
  return `${track.source ?? "netease"}:${track.id}`
}

export function isCatalogTrack(track: PlayerTrack) {
  return track.source == null || track.source === "netease"
}

export function catalogLink(path: string, params: Record<string, string>) {
  return `${path}?${new URLSearchParams(params)}`
}

export function trackInfo(track: PlayerTrack) {
  return [track.title, track.artists.map(({ name }) => name).join(" / "), track.album?.name]
    .filter(Boolean)
    .join(" — ")
}

export function trackShareUrl(track: PlayerTrack, format: "web" | "mobile") {
  const id = track.commentType === 4 ? track.commentId : track.id
  const resource = track.commentType === 4 ? "program" : "song"
  const prefix = format === "mobile" ? "https://y.music.163.com/m" : "https://music.163.com/#"
  return catalogLink(`${prefix}/${resource}`, { id: id ?? track.id })
}

export function tracksToCsv(tracks: readonly PlayerTrack[]) {
  function cell(value: string) {
    // Music metadata is untrusted and may be opened in a spreadsheet.
    const text = /^[\s]*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value
    return `"${text.replaceAll('"', '""')}"`
  }

  const rows = [["标题", "歌手", "专辑", "时长"], ...tracks.map((track) => {
    const duration = Math.max(0, Math.floor(track.duration ?? 0))
    return [
      track.title,
      track.artists.map(({ name }) => name).join(" / "),
      track.album?.name ?? "",
      `${String(Math.floor(duration / 60)).padStart(2, "0")}:${String(duration % 60).padStart(2, "0")}`,
    ]
  })]
  return `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}`
}
