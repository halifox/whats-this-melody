import { useContext, useEffect, useRef, useState } from "react"
import { toast } from "@/components/ui/toast"
import { LibraryContext } from "@/features/library/library-context"
import { readStoredSession } from "@/features/library/library-session"
import { getLocalPlaylists } from "@/features/library/local-playlists"
import { episodeTrack, type RadioProgram } from "@/features/media/media-model"
import type { PlayerTrack } from "@/features/player/engine/player"
import { usePlayer } from "@/features/player/player-context"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { toNeteaseTrack, type NeteaseSong } from "@/lib/netease"
import { getNeteaseCookie } from "@/lib/netease-session"

import type { CatalogKind } from "./catalog-model"
import { fetchPlaylistTracks, type PlaylistDetail } from "./playlist-queries"

async function fetchResourceTracks(kind: CatalogKind, id: string, cookie: string, signal: AbortSignal): Promise<PlayerTrack[]> {
  const netease = { checkCode: "catalog" } as const
  switch (kind) {
    case "playlist": {
      const local = getLocalPlaylists().find((playlist) => playlist.id === id)
      if (local) return local.tracks.map((track) => ({ ...track, playlistId: id }))
      const { data } = await axios.get<{ playlist?: PlaylistDetail }>("/playlist/detail", { params: { id, s: 0, cookie }, signal, netease })
      if (!data.playlist) return []
      const { trackIds, trackCount } = data.playlist
      const firstPage = {
        ...data.playlist,
        trackIds: Array.isArray(trackIds) ? trackIds.slice(0, 100) : undefined,
        trackCount: Math.min(trackCount ?? 100, 100),
      }
      const songs = await fetchPlaylistTracks(firstPage, { signal, cookie, checkCode: "catalog" })
      return songs.slice(0, 100).map((song) => ({ ...toNeteaseTrack(song), playlistId: id }))
    }
    case "album": {
      const { data } = await axios.get<{ songs?: NeteaseSong[] }>("/album", { params: { id, cookie }, signal, netease })
      return (data.songs ?? []).map(toNeteaseTrack)
    }
    case "radio": {
      const { data } = await axios.get<{ programs?: RadioProgram[] }>("/dj/program", { params: { rid: id, limit: 100, offset: 0, cookie }, signal, netease })
      return (data.programs ?? []).map(episodeTrack)
    }
    default:
      return []
  }
}

// Track objects identify queues started from cards while playback and navigation change.
const resourceByTrack = new WeakMap<PlayerTrack, string>()
const activeRequests = new WeakMap<ReturnType<typeof usePlayer>["getSnapshot"], AbortController>()

function sessionKey() {
  const stored = readStoredSession()
  return JSON.stringify([stored?.profile.id, stored?.mode, stored?.mode === "uid" ? "" : stored?.cookie, getNeteaseCookie()])
}

export function useResourcePlayback(kind: CatalogKind) {
  const playback = usePlayer()
  const library = useContext(LibraryContext)
  const mode = library?.mode
  const profileId = library?.profile?.id
  const restoring = library?.isRestoring
  const [loading, setLoading] = useState<string>()
  const request = useRef<AbortController>(null)
  useEffect(() => () => request.current?.abort(), [profileId, mode, restoring])

  function isCurrent(id: string, player: ReturnType<typeof playback.getSnapshot>) {
    return player.mode === "normal" && player.current && (
      kind === "playlist" ? player.current.playlistId === id : resourceByTrack.get(player.current) === `${kind}:${id}`
    )
  }

  async function play(id: string) {
    if (restoring) return
    activeRequests.get(playback.getSnapshot)?.abort()
    const player = playback.getSnapshot()
    if (isCurrent(id, player) && player.status !== "error") {
      if (player.status === "playing") playback.pause()
      else await playback.resume()
      return
    }
    const controller = new AbortController()
    request.current = controller
    activeRequests.set(playback.getSnapshot, controller)
    const { current, playbackId } = player
    const session = sessionKey()
    setLoading(id)
    try {
      const tracks = await fetchResourceTracks(kind, id, mode === "uid" ? "" : getNeteaseCookie(), controller.signal)
      const latest = playback.getSnapshot()
      if (controller.signal.aborted || latest.current !== current || latest.playbackId !== playbackId || session !== sessionKey()) return
      if (!tracks[0]) {
        toast.add({ title: "暂无可播放内容", type: "error" })
        return
      }
      for (const track of tracks) resourceByTrack.set(track, `${kind}:${id}`)
      await playback.play(tracks[0], tracks)
    } catch (error) {
      if (!controller.signal.aborted && session === sessionKey()) {
        toast.add({ title: "载入播放列表失败", description: error instanceof Error ? error.message : undefined, type: "error" })
      }
    } finally {
      if (activeRequests.get(playback.getSnapshot) === controller) activeRequests.delete(playback.getSnapshot)
      if (request.current === controller) {
        request.current = null
        setLoading(undefined)
      }
    }
  }
  const player = playback.getSnapshot()
  return { loading, play, restoring, isPlaying: (id: string) => isCurrent(id, player) && player.status === "playing" }
}
