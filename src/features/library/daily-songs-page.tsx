'use client'

import { pageTitles } from "@/lib/page-titles"
import type { PlayerTrack } from "@/features/player/engine/player"
import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { useLibrary } from "./library-context"
import { fetchDailySongs } from "./library-queries"
import { LibraryAccess } from "./library-access"
import { LibrarySongList } from "./library-song-list"
function dailyDate() {
  const date = new Date()
  if (date.getHours() < 6) date.setDate(date.getDate() - 1)
  return date.toDateString()
}

export function DailySongsPage() {
  const { profile, mode, canManageLibrary, isRestoring, requireAccount, getActiveAccount, showNotice } = useLibrary()
  const queryClient = useQueryClient()
  const [day, setDay] = useState(dailyDate)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function updateDay() {
      setDay(dailyDate())
      const next = new Date()
      if (next.getHours() >= 6) next.setDate(next.getDate() + 1)
      next.setHours(6, 0, 0, 0)
      clearTimeout(timer)
      timer = setTimeout(updateDay, next.getTime() - Date.now())
    }
    timer = setTimeout(updateDay, 0)
    window.addEventListener("focus", updateDay)
    return () => {
      window.removeEventListener("focus", updateDay)
      clearTimeout(timer)
    }
  }, [])
  const key = ["library", profile?.id, mode, "daily", day] as const
  const daily = useQuery({
    queryKey: key, queryFn: async ({ signal }) => {
      const tracks = await fetchDailySongs(signal)
      return { tracks, updatedAt: Date.now() }
    },
    enabled: canManageLibrary && !isRestoring, staleTime: Infinity,
  })

  async function dislike(song: PlayerTrack) {
    if (!requireAccount()) return
    const account = getActiveAccount()
    if (!account) return
    await axios.get("/recommend/songs/dislike", {
      params: { id: song.id, cookie: account.cookie, timestamp: Date.now() }, netease: { checkCode: "library" },
    })
    if (getActiveAccount() !== account) return
    queryClient.setQueryData<typeof daily.data>(key, (previous) => previous && ({
      ...previous,
      tracks: previous.tracks.filter((track) => track.id !== song.id),
    }))
    showNotice("已减少此类歌曲推荐", "success")
  }

  const updated = daily.data ? new Date(daily.data.updatedAt) : undefined
  return <LibraryAccess title={pageTitles.dailySongs} description={updated
    ? <span>更新于 <time dateTime={updated.toISOString()}>{updated.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</time></span>
    : "每日 6:00 更新"}>
    <LibrarySongList tracks={daily.data?.tracks} pending={daily.isPending} refreshing={daily.isFetching} error={daily.error} retry={daily.refetch} onDislike={dislike} />
  </LibraryAccess>
}
