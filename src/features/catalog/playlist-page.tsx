'use client'
import { PageHeader } from "@/features/shell/page-header"
import { parseAsString, useQueryState } from "nuqs"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { PlaylistLibraryActions } from "@/features/library/library-controls"
import { useLibrary } from "@/features/library/library-context"
import { changePlaylistTracks } from "@/features/library/library-mutations"
import { PlaylistSortButton } from "@/features/library/playlist-sort-button"
import type { PlayerTrack } from "@/features/player/engine/player"
import { useCoverVisible, usePreferences } from "@/features/settings/preferences"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { toNeteaseTrack } from "@/lib/netease"
import { getNeteaseCookie } from "@/lib/netease-session"
import { CatalogState, CatalogTracks } from "./catalog-content"
import { catalogCover } from "./catalog-model"
import { fetchPlaylistTracks, type PlaylistDetail } from "./playlist-queries"
import { ResourceActions } from "./resource-actions"
import { EnqueuePlaylistButton, ResourceHeader, ResourceHeaderSkeleton, ResourceSongSections, ResourceTags } from "./resource-header"

function formattedDate(timestamp?: number) {
  return timestamp ? new Date(timestamp).toLocaleDateString("zh-CN") : undefined
}

export function PlaylistPage() {
  const [id] = useQueryState("id", parseAsString)
  if (!id) return <CatalogState empty>{null}</CatalogState>
  return <PlaylistDetails key={id} id={id} />
}

function PlaylistDetails({ id }: { id: string }) {
  const { profile, mode, canManageLibrary, isRestoring } = useLibrary()
  const cookie = mode === "uid" ? "" : getNeteaseCookie()
  const { playlistPageElements } = usePreferences()
  const showCover = useCoverVisible("list")
  const queryClient = useQueryClient()
  const playlist = useQuery({
    queryKey: ["playlist", id, "details", profile?.id, mode],
    enabled: !isRestoring,
    queryFn: async ({ signal }) => {
      const { data } = await axios.get<{ playlist?: PlaylistDetail } | null>("/playlist/detail", {
        params: { id, s: 0, cookie, timestamp: Date.now() },
        signal, netease: { checkCode: "catalog" },
      })
      return data?.playlist ?? null
    },
  })
  const info = playlist.data
  const songs = useQuery({
    queryKey: ["playlist", id, "tracks", profile?.id, mode, playlist.dataUpdatedAt],
    enabled: Boolean(info) && !isRestoring,
    queryFn: ({ signal }) => info ? fetchPlaylistTracks(info, { signal, cookie, checkCode: "catalog" }) : [],
  })
  const tracks = (songs.data ?? []).map((song) => ({ ...toNeteaseTrack(song), playlistId: id }))
  const owner = info?.creator?.userId ?? info?.userId
  const date = formattedDate(info?.updateTime || info?.createTime)
  const canEdit = canManageLibrary && owner != null && String(owner) === profile?.id
  const isPrivate = info?.privacy === 10
  const songList = <CatalogState pending={songs.isPending} fallback={<CatalogTracks loading playAllInHeader filterable />} error={songs.error} retry={songs.refetch}>
    <CatalogTracks tracks={tracks} playAllInHeader filterable onRemoveFromPlaylist={canEdit ? removeTracks : undefined} />
  </CatalogState>

  async function removeTracks(selection: readonly PlayerTrack[]) {
    if (!canEdit) return
    await changePlaylistTracks(id, selection, "del")
    await queryClient.invalidateQueries({ queryKey: ["playlist", id] })
    await queryClient.invalidateQueries({ queryKey: ["library", profile?.id] })
  }

  return (
    <section className="flex flex-col gap-5">
      {!info && !playlist.isPending && <PageHeader title="歌单" />}
      <CatalogState pending={playlist.isPending} error={info ? undefined : playlist.error} empty={!info}
        retry={playlist.refetch} fallback={<>
          <ResourceHeaderSkeleton label="歌单" showCover={showCover} description={playlistPageElements.description} actions={4} />
          <ResourceSongSections id={id} type={2} loading>
            <CatalogTracks loading playAllInHeader filterable />
          </ResourceSongSections>
        </>}>
        {info && playlist.error && <Alert variant="destructive">
          <AlertDescription>{playlist.error.message}</AlertDescription>
          <AlertAction><Button variant="outline" size="sm" onClick={() => void playlist.refetch()}>重试</Button></AlertAction>
        </Alert>}
        {info && <ResourceHeader
          name={info.name}
          cover={catalogCover(info)}
          showCover={showCover}
          description={playlistPageElements.description ? info.description : undefined}
          details={<>
            {playlistPageElements.creator && info.creator?.nickname && <span>{info.creator.nickname}</span>}
            {playlistPageElements.time && date && <time>{date}</time>}
            <span>{info.trackCount ?? tracks.length} 首</span>
            {playlistPageElements.tags && info.tags && <ResourceTags tags={info.tags} />}
          </>}
          tracks={tracks}
          actions={<>
            <EnqueuePlaylistButton tracks={tracks} />
            <PlaylistLibraryActions playlistId={id} ownerId={owner == null ? undefined : String(owner)} subscribed={info.subscribed}
              name={info.name} description={info.description} tags={info.tags} privacy={info.privacy} />
            {canEdit && tracks.length > 1 && <PlaylistSortButton playlistId={id} tracks={tracks} />}
            <ResourceActions kind="playlist" id={id} name={info.name} />
          </>}
        />}
        {isPrivate ? songList : <ResourceSongSections id={id} type={2}>{songList}</ResourceSongSections>}
      </CatalogState>
    </section>
  )
}
