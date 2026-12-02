import { neteaseAxios as axios } from "@/lib/browser-http"
import type { PlayerTrack } from "@/features/player/engine/player"
import { getNeteaseCookie } from "@/lib/netease"

export async function changePlaylistTracks(playlistId: string, tracks: readonly PlayerTrack[], op: "add" | "del", cookie = getNeteaseCookie()) {
  const ids = [...new Set(tracks.filter((track) => track.source === "netease").map(({ id }) => id))]
  if (!ids.length) throw new Error("请选择网易云音乐歌曲")
  await axios.post("/playlist/tracks", new URLSearchParams({ pid: playlistId, tracks: ids.join(","), op }), {
    params: { cookie, timestamp: Date.now() }, netease: { checkCode: "library" },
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
  const { data: { data } } = await axios.get<{ data?: SongFile[] }>("/song/url/v1", {
    params: { id: track.id, level: "exhigh", cookie, timestamp: Date.now() }, netease: { checkCode: "library" },
  })
  const song = data?.[0]
  if (!song?.md5 || !song?.size || !song?.type) throw new Error("获取歌曲文件信息失败")
  const { data: imported } = await axios.post<{ data?: { failed?: { code?: number; msg?: string }[] } }>("/cloud/import", undefined, {
    params: {
      id: song.id, song: track.title, fileType: song.type, fileSize: song.size, cookie,
      bitrate: Math.floor(song.br / 1000), md5: song.md5, timestamp: Date.now(),
    },
    netease: { checkCode: "library" },
  })
  const failure = imported.data?.failed?.[0]
  if (failure?.code === -200) throw new Error(failure.msg || "导入云盘失败")
}
