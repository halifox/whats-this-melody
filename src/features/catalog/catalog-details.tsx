'use client'

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"
import { MessageCircleIcon } from "lucide-react"
import type { ReactNode } from "react"
import Link from "next/link"
import { useSearchParams, usePathname } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { LibraryResourceAction, PlaylistLibraryActions } from "@/features/library/library-controls"
import { useLibrary } from "@/features/library/library-context"
import { changePlaylistTracks } from "@/features/library/library-mutations"
import { LocalPlaylistPage } from "@/features/library/local-playlist-page"
import { useLocalPlaylists } from "@/features/library/local-playlists"
import { PlaylistSortButton } from "@/features/library/playlist-sort-button"
import type { PlayerTrack } from "@/features/player/engine/player"
import { usePreferences } from "@/features/settings/preferences"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { toNeteaseTrack, type NeteaseSong } from "@/lib/netease"

import { CatalogGrid, CatalogState, CatalogTabs, CatalogTracks, Cover } from "./catalog-content"
import { catalogCover, songDetails, type CatalogEntry } from "./catalog-model"

interface Resource extends CatalogEntry {
  briefDesc?: string
  description?: string
  tags?: string[]
  creator?: { nickname?: string; userId?: string | number }
  userId?: string | number
  publishTime?: number
  createTime?: number
  privacy?: number
  tracks?: NeteaseSong[]
  trackIds?: { id: number | string }[]
}

export function ResourceHeader({
  name, cover, description, details, actions, artist,
}: {
  name: string
  cover?: string
  description?: string
  details?: ReactNode
  actions?: ReactNode
  artist?: boolean
}) {
  return (
    <header className="flex flex-col items-start gap-5 sm:flex-row sm:items-end sm:gap-6">
      <Cover url={cover} className={`size-36 sm:size-48 ${artist ? "rounded-full" : "rounded-xl"}`} />
      <div className="flex min-w-0 flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{name}</h1>
        {details && <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">{details}</div>}
        {description && <p className="max-h-32 max-w-3xl overflow-auto whitespace-pre-line text-sm text-muted-foreground">{description}</p>}
        {actions && <div className="flex flex-wrap items-center gap-2 pt-1">{actions}</div>}
      </div>
    </header>
  )
}

function CommentLink({ id, type }: { id: string; type: number }) {
  return (
    <Button variant="outline" nativeButton={false} render={<Link href={`/comment?${new URLSearchParams({ id, type: String(type) })}`} />}>
      <MessageCircleIcon data-icon="inline-start" />评论
    </Button>
  )
}

function formattedDate(timestamp?: number) {
  return timestamp ? new Date(timestamp).toLocaleDateString("zh-CN") : undefined
}

export function AlbumPage() {
  const params = useSearchParams()
  const id = params.get("id")
  const { profile, mode, canManageLibrary } = useLibrary()
  const album = useQuery({
    queryKey: ["netease", "album", id, profile?.id, mode],
    enabled: Boolean(id),
    queryFn: ({ signal }) => axios.get<{ album?: Resource; songs?: NeteaseSong[] }>(
      "/album",
      { params: { id: id ?? "" }, signal, netease: { checkCode: "catalog" } },
    ).then(({ data }) => data),
  })
  const dynamic = useQuery({
    queryKey: ["netease", "album-dynamic", id, profile?.id, mode],
    enabled: Boolean(id) && canManageLibrary,
    queryFn: ({ signal }) => axios.get<{ isSub?: boolean }>(
      "/album/detail/dynamic",
      { params: { id: id ?? "" }, signal, netease: { checkCode: "catalog" } },
    ).then(({ data }) => data),
  })
  const info = album.data?.album
  const tracks = (album.data?.songs ?? []).map(toNeteaseTrack)
  const date = formattedDate(info?.publishTime)

  if (!id) return <CatalogState empty>{null}</CatalogState>
  return (
    <section className="flex flex-col gap-5">
      <CatalogState pending={album.isPending} error={album.error} empty={!info} retry={album.refetch}>
        {info && <ResourceHeader
          name={info.name}
          cover={catalogCover(info)}
          description={info.description}
          details={<>{info.artist?.name && <span>{info.artist.name}</span>}{date && <time>{date}</time>}<span>{tracks.length} 首</span></>}
          actions={<><LibraryResourceAction kind="albums" id={id} subscribed={dynamic.data?.isSub} /><CommentLink id={id} type={3} /></>}
        />}
        {tracks.length > 0 && <CatalogTracks key={id} tracks={tracks} filterable />}
      </CatalogState>
    </section>
  )
}

async function playlistTracks(id: string, playlist: Resource, signal: AbortSignal) {
  const declaredTotal = playlist.trackCount ?? playlist.trackIds?.length
  if (declaredTotal !== undefined && (playlist.tracks?.length ?? 0) >= declaredTotal) return playlist.tracks ?? []

  const results: NeteaseSong[] = []
  const limit = 500
  for (let offset = 0; declaredTotal === undefined || offset < declaredTotal; ) {
    const { data: { songs = [] } } = await axios.get<{ songs?: NeteaseSong[] }>(
      "/playlist/track/all",
      { params: { id, limit, offset, timestamp: Date.now() }, signal, netease: { checkCode: "catalog" } },
    )
    if (!songs.length) break
    results.push(...songs)
    offset += songs.length
    if (declaredTotal === undefined && songs.length < limit) break
  }

  if (!playlist.trackIds?.length || results.length >= playlist.trackIds.length) {
    return results.length ? results : playlist.tracks ?? []
  }

  const known = new Map([...(playlist.tracks ?? []), ...results].map((song) => [String(song.id), song]))
  const missing = playlist.trackIds.map(({ id }) => id).filter((id) => !known.has(String(id)))
  for (let offset = 0; offset < missing.length; offset += limit) {
    const songs = await songDetails(missing.slice(offset, offset + limit), signal)
    songs.forEach((song) => known.set(String(song.id), song))
  }
  return playlist.trackIds.flatMap(({ id }) => {
    const song = known.get(String(id))
    return song ? [song] : []
  })
}

export function PlaylistPage() {
  const params = useSearchParams()
  const id = params.get("id")
  const local = useLocalPlaylists()

  if (!id) return <CatalogState empty>{null}</CatalogState>
  if (local.some((playlist) => playlist.id === id)) return <LocalPlaylistPage key={id} id={id} />
  return <OnlinePlaylistPage key={id} id={id} />
}

function OnlinePlaylistPage({ id }: { id: string }) {
  const { profile, mode, canManageLibrary } = useLibrary()
  const { playlistPageElements } = usePreferences()
  const queryClient = useQueryClient()
  const playlist = useQuery({
    queryKey: ["playlist", id, "details", profile?.id, mode],
    queryFn: ({ signal }) => axios.get<{ playlist?: Resource }>(
      "/playlist/detail",
      { params: { id, s: 0, timestamp: Date.now() }, signal, netease: { checkCode: "catalog" } },
    ).then(({ data }) => data),
  })
  const info = playlist.data?.playlist
  const songs = useQuery({
    queryKey: ["playlist", id, "tracks", profile?.id, mode, info?.trackCount, info?.trackIds?.at(-1)?.id],
    enabled: Boolean(info),
    queryFn: ({ signal }) => info ? playlistTracks(id, info, signal) : [],
  })
  const tracks = (songs.data ?? []).map((song) => ({ ...toNeteaseTrack(song), playlistId: id }))
  const owner = info?.creator?.userId ?? info?.userId
  const date = formattedDate(info?.createTime)
  const canEdit = canManageLibrary && owner != null && String(owner) === profile?.id

  async function removeTracks(selection: readonly PlayerTrack[]) {
    if (!canEdit) return
    await changePlaylistTracks(id, selection, "del")
    await queryClient.invalidateQueries({ queryKey: ["playlist", id] })
    await queryClient.invalidateQueries({ queryKey: ["library", profile?.id] })
  }

  return (
    <section className="flex flex-col gap-5">
      <CatalogState pending={playlist.isPending} error={playlist.error} empty={!info} retry={playlist.refetch}>
        {info && <ResourceHeader
          name={info.name}
          cover={catalogCover(info)}
          description={playlistPageElements.description ? info.description : undefined}
          details={<>
            {playlistPageElements.creator && info.creator?.nickname && <span>{info.creator.nickname}</span>}
            {playlistPageElements.time && date && <time>{date}</time>}
            <span>{info.trackCount ?? tracks.length} 首</span>
            {playlistPageElements.tags && info.tags?.map((tag) => <Badge key={tag} variant="secondary">{tag}</Badge>)}
          </>}
          actions={<>
            <PlaylistLibraryActions playlistId={id} ownerId={owner == null ? undefined : String(owner)} subscribed={info.subscribed}
              name={info.name} description={info.description} tags={info.tags} privacy={info.privacy} />
            {canEdit && tracks.length > 1 && <PlaylistSortButton playlistId={id} tracks={tracks} />}
            <CommentLink id={id} type={2} />
          </>}
        />}
        <CatalogState pending={songs.isPending} error={songs.error} empty={!tracks.length} retry={songs.refetch}>
          <CatalogTracks key={id} tracks={tracks} filterable onRemoveFromPlaylist={canEdit ? removeTracks : undefined} />
        </CatalogState>
      </CatalogState>
    </section>
  )
}

const artistTabs = { songs: "单曲", albums: "专辑", videos: "MV" }
const artistCollections = {
  songs: { endpoint: "/artist/songs", key: "songs" },
  albums: { endpoint: "/artist/album", key: "hotAlbums", kind: "album" },
  videos: { endpoint: "/artist/mv", key: "mvs", kind: "video" },
} as const
type ArtistTab = keyof typeof artistTabs

export function ArtistPage() {
  const params = useSearchParams()
  const pathname = usePathname()
  const id = params.get("id")
  const { profile, mode } = useLibrary()
  const segment = pathname.split("/")[2]
  const tab = Object.hasOwn(artistTabs, segment) ? segment as ArtistTab : "songs"
  const collection = artistCollections[tab]
  const artist = useQuery({
    queryKey: ["netease", "artist", id, profile?.id, mode],
    enabled: Boolean(id),
    queryFn: async ({ signal }) => {
      const { data } = await axios.get<{ data?: { artist?: Resource; followed?: boolean } }>(
        "/artist/detail",
        { params: { id: id ?? "" }, signal, netease: { checkCode: "catalog" } },
      )
      return data.data
    },
  })
  const collections = useInfiniteQuery({
    queryKey: ["netease", "artist", id, tab, profile?.id, mode],
    enabled: Boolean(id),
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) => axios.get<{
      songs?: NeteaseSong[]
      hotAlbums?: CatalogEntry[]
      mvs?: CatalogEntry[]
      more?: boolean
      hasMore?: boolean
    }>(
      collection.endpoint,
      { params: { id: id ?? "", limit: 50, offset: pageParam, order: tab === "songs" ? "hot" : undefined }, signal, netease: { checkCode: "catalog" } },
    ).then(({ data }) => data),
    getNextPageParam: (page, _pages, offset) => (page.more || page.hasMore) && page[collection.key]?.length ? offset + 50 : undefined,
  })
  const info = artist.data?.artist
  const pages = collections.data?.pages ?? []
  const tracks = pages.flatMap(({ songs }) => songs ?? []).map(toNeteaseTrack)
  const entries = tab === "songs" ? [] : pages.flatMap((page) => page[artistCollections[tab].key] ?? [])

  if (!id) return <CatalogState empty>{null}</CatalogState>
  return (
    <section className="flex flex-col gap-5">
      <CatalogState pending={artist.isPending} error={artist.error} empty={!info} retry={artist.refetch}>
        {info && <ResourceHeader name={info.name} cover={catalogCover(info)} artist description={info.briefDesc}
          actions={<LibraryResourceAction kind="artists" id={id} subscribed={artist.data?.followed} />} />}
      </CatalogState>
      <CatalogTabs root="/artist" tabs={artistTabs} query={params} />
      <CatalogState pending={collections.isPending} error={collections.isError && !pages.length ? collections.error : null}
        empty={!entries.length && !tracks.length} retry={collections.refetch}>
        {"kind" in collection ? <CatalogGrid entries={entries} kind={collection.kind} /> : <CatalogTracks tracks={tracks} />}
        {collections.hasNextPage && (
          <div className="flex justify-center">
            <Button variant="outline" disabled={collections.isFetchingNextPage} onClick={() => void collections.fetchNextPage()}>
              {collections.isFetchingNextPage ? "正在加载" : collections.isFetchNextPageError ? "重试加载" : "加载更多"}
            </Button>
          </div>
        )}
      </CatalogState>
    </section>
  )
}
