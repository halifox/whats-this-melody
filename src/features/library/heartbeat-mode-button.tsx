import { useEffect, useRef, useState } from "react"
import { HeartPulse } from "lucide-react"
import { Spinner } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import type { PlayerTrack } from "@/features/player/engine/player"
import { usePlayer } from "@/features/player/player-context"
import { useLibrary } from "./library-context"
import { fetchHeartbeatTracks, fetchLikedSongs, useLibraryCollection } from "./library-queries"

export function HeartbeatModeButton({ compact, variant = "outline", playlistId, track }: {
  compact?: boolean
  variant?: "outline" | "ghost"
  playlistId?: string
  track?: PlayerTrack
}) {
  const { profile, requireAccount, getActiveAccount, showNotice } = useLibrary()
  const playlists = useLibraryCollection("playlists")
  const player = usePlayer()
  const active = player.mode === "heartbeat"
  const [pending, setPending] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const label = active ? "关闭心动模式" : "心动模式"

  async function toggle() {
    if (active) {
      await player.exitHeartbeat()
      return
    }
    if (request.current || !requireAccount()) return
    const account = getActiveAccount()
    if (!account) return
    const current = player.current
    if (!current && !track) {
      showNotice("请先播放一首歌曲", "info")
      return
    }
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    try {
      const items = playlists.data ?? (await playlists.refetch()).data
      if (controller.signal.aborted || getActiveAccount()?.cookie !== account.cookie) return
      const liked = items?.find((item) => item.ownerId === profile?.id && item.specialType === 5) ?? items?.[0]
      const playlist = playlistId ?? current?.playlistId ?? liked?.id
      if (!playlist) throw new Error("找不到用于生成推荐的歌单")
      let start = track ?? current
      if (start?.source !== "netease" || !/^\d+$/.test(start.id)) {
        const seeds = await fetchLikedSongs(playlist, controller.signal, false, account.cookie)
        start = seeds[Math.floor(Math.random() * seeds.length)]
      }
      if (controller.signal.aborted || getActiveAccount()?.cookie !== account.cookie) return
      if (!start) throw new Error("请先在歌单中添加歌曲")
      const recommendations = await fetchHeartbeatTracks(start.id, playlist, controller.signal, account.cookie)
      if (controller.signal.aborted || getActiveAccount()?.cookie !== account.cookie) return
      const latest = player.getSnapshot().current
      if (latest?.id !== current?.id || latest?.source !== current?.source) return
      if (!recommendations.some((item) => item.id !== start.id)) throw new Error("暂无心动推荐歌曲")
      await player.playHeartbeat(start, recommendations)
      showNotice("已开启心动模式", "success")
    } catch (error) {
      if (!controller.signal.aborted && getActiveAccount()?.cookie === account.cookie) {
        showNotice(error instanceof Error ? error.message : "无法开启心动模式", "error")
      }
    } finally {
      if (!controller.signal.aborted) setPending(false)
      request.current = null
    }
  }

  return <Button variant={active ? "secondary" : variant} size={compact ? "icon-sm" : "sm"} aria-label={label} aria-pressed={active}
    title={label} disabled={pending} onClick={() => void toggle()}>
    {pending ? <Spinner data-icon={compact ? undefined : "inline-start"} /> : <HeartPulse data-icon={compact ? undefined : "inline-start"} />}
    {!compact && label}
  </Button>
}
