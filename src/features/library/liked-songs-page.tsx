'use client'

import { pageTitles } from "@/lib/page-titles"
import type { PlayerTrack } from "@/features/player/engine/player"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { HeartbeatModeButton } from "./heartbeat-mode-button"
import { PlaylistSortButton } from "./playlist-sort-button"
import { useLibrary } from "./library-context"
import { PlaylistLibraryActions } from "./playlist-library-actions"
import { changePlaylistTracks } from "./library-mutations"
import { fetchLikedSongs, useLibraryCollection } from "./library-queries"
import { LibraryAccess } from "./library-access"
import { LibrarySongList } from "./library-song-list"
import { ResourceActions } from "@/features/catalog/resource-actions"
export function LikedSongsPage() {
  const { profile, mode, canManageLibrary, isRestoring, requireAccount, getActiveAccount, showNotice } = useLibrary()
  const queryClient = useQueryClient()
  const playlists = useLibraryCollection("playlists")
  const liked = playlists.data?.find((item) => item.ownerId === profile?.id && item.specialType === 5)
  const key = ["library", profile?.id, mode, "likedTracks", liked?.id] as const
  const tracks = useQuery({
    queryKey: key, queryFn: ({ signal }) => fetchLikedSongs(liked!.id, signal, mode === "uid"),
    enabled: !!liked && !isRestoring, staleTime: 60_000,
  })

  async function remove(songs: readonly PlayerTrack[]) {
    if (!liked || !requireAccount()) return
    const account = getActiveAccount()
    if (!account) return
    await changePlaylistTracks(liked.id, songs, "del", account.cookie)
    await queryClient.invalidateQueries({ queryKey: ["library", profile?.id] })
    showNotice("已从我喜欢的音乐移除", "success")
  }

  return <LibraryAccess title={pageTitles.likedSongs} publicOnly>
    <LibrarySongList tracks={tracks.data} pending={playlists.isPending || (!!liked && tracks.isPending)}
      refreshing={playlists.isFetching || tracks.isFetching} error={playlists.error ?? tracks.error}
      retry={playlists.error ? playlists.refetch : tracks.refetch} onRemove={canManageLibrary ? remove : undefined}
      commands={liked && <>
        <ResourceActions kind="playlist" id={liked.id} name={liked.name} />
        {canManageLibrary && <>
          <PlaylistLibraryActions playlistId={liked.id} ownerId={liked.ownerId} name={liked.name} />
          {(tracks.data?.length ?? 0) > 0 && <HeartbeatModeButton playlistId={liked.id} track={tracks.data?.[0]} />}
          <PlaylistSortButton tracks={tracks.data ?? []} playlistId={liked.id} />
        </>}
      </>}
    />
  </LibraryAccess>
}
