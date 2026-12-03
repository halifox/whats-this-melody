'use client'

import type { PlayerTrack } from "@/features/player/engine/player"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { useLibrary } from "./library-context"
import { fetchDailySongs } from "./library-queries"
import { LibraryAccess } from "./library-access"
import { LibrarySongList } from "./library-song-list"
function dailyDate() {
  const date = new Date()
  date.setHours(date.getHours() - 6)
  return date.toDateString()
}

export function DailySongsPage() {
  const { profile, mode, canManageLibrary, isRestoring, requireAccount, getActiveAccount, showNotice } = useLibrary()
  const queryClient = useQueryClient()
  const key = ["library", profile?.id, mode, "daily", dailyDate()] as const
  const daily = useQuery({
    queryKey: key, queryFn: ({ signal }) => fetchDailySongs(signal),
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
    queryClient.setQueryData<PlayerTrack[]>(key, (previous) => previous?.filter((track) => track.id !== song.id))
    showNotice("已减少此类歌曲推荐", "success")
  }

  return <LibraryAccess title="每日推荐">
    <LibrarySongList tracks={daily.data} pending={daily.isPending} refreshing={daily.isFetching} error={daily.error} refresh={daily.refetch} onDislike={dislike} />
  </LibraryAccess>
}
