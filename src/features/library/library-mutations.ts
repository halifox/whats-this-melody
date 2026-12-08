import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import type { PlayerTrack } from "@/features/player/engine/player"
import { getNeteaseCookie } from "@/features/netease/session"

export async function changePlaylistTracks(playlistId: string, tracks: readonly PlayerTrack[], op: "add" | "del", cookie = getNeteaseCookie()) {
  const ids = [...new Set(tracks.filter((track) => track.source === "netease").map(({ id }) => id))]
  if (!ids.length) throw new Error("请选择网易云音乐歌曲")
  await axios.post("/playlist/tracks", new URLSearchParams({ pid: playlistId, tracks: ids.join(","), op }), {
    params: { cookie, timestamp: Date.now() }, netease: { checkCode: "library" },
  })
}

interface SongFile {
  id: number | string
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
  const bitrate = String(Math.floor(song.br / 1000))
  const checkInput = new URLSearchParams({ fileSize: String(song.size), bitrate, md5: song.md5 })
  if (song.id) checkInput.set("id", String(song.id))
  const { data: checked } = await axios.post<{ code?: number; data?: { songId?: string } }>("/cloud/import/check", checkInput, {
    params: { cookie, timestamp: Date.now() }, netease: { checkCode: "library" },
  })
  const songId = checked?.data?.songId
  if (checked?.code !== 200 || typeof songId !== "string" || !/^[1-9]\d{0,19}$/.test(songId)) {
    throw new Error("网易云音乐未返回可导入的歌曲 ID")
  }
  const { data: imported } = await axios.post<{ data?: { failed?: { code?: number; msg?: string }[] } }>(
    "/cloud/import",
    new URLSearchParams({ songId, song: track.title, fileType: song.type, bitrate }),
    { params: { cookie, timestamp: Date.now() }, netease: { checkCode: "library" } },
  )
  const failure = imported.data?.failed?.[0]
  if (failure?.code === -200) throw new Error(failure.msg || "导入云盘失败")
}
