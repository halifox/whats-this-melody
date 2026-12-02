import type { PlayerTrack } from "@/features/player/engine/player"
import { getNeteaseCookie } from "@/lib/netease"
import { libraryRequest } from "./library-queries"

export async function changePlaylistTracks(playlistId: string, tracks: readonly PlayerTrack[], op: "add" | "del", cookie = getNeteaseCookie()) {
  const ids = [...new Set(tracks.filter((track) => track.source === "netease").map(({ id }) => id))]
  if (!ids.length) throw new Error("请选择网易云音乐歌曲")
  await libraryRequest("/playlist/tracks", { cookie }, {
    method: "POST", body: new URLSearchParams({ pid: playlistId, tracks: ids.join(","), op }),
  })
}

interface SongFile {
  id: number
  type: string
  size: number
  br: number
  md5: string
}

export async function importTrackToCloud(track: PlayerTrack, cookie = getNeteaseCookie()) {
  const { data } = await libraryRequest<{ code: number; data?: SongFile[] }>("/song/url/v1", { id: track.id, level: "exhigh", cookie })
  const song = data?.[0]
  if (!song?.md5 || !song?.size || !song?.type) throw new Error("获取歌曲文件信息失败")
  const imported = await libraryRequest<{ code: number; data?: { failed?: { code?: number; msg?: string }[] } }>(
    "/cloud/import", {
      id: song.id, song: track.title, fileType: song.type, fileSize: song.size, cookie,
      bitrate: Math.floor(song.br / 1000), md5: song.md5,
    }, { method: "POST" },
  )
  const failure = imported.data?.failed?.[0]
  if (failure?.code === -200) throw new Error(failure.msg || "导入云盘失败")
}
