'use client'
import { PageHeader } from "@/features/shell/page-header"
import { parseAsString, useQueryState } from "nuqs"
import { useQuery } from "@tanstack/react-query"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { LibraryResourceAction } from "@/features/library/library-controls"
import { useLibrary } from "@/features/library/library-context"
import { useCoverVisible, usePreferences } from "@/features/settings/preferences"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { toNeteaseTrack, type NeteaseSong } from "@/features/netease/tracks"
import { CatalogState, CatalogTracks } from "./catalog-content"
import { catalogCover, type CatalogEntry } from "./catalog-model"
import { ResourceActions } from "./resource-actions"
import { ResourceHeader, ResourceHeaderSkeleton, ResourceSongSections, ResourceTags } from "./resource-header"

interface Album extends CatalogEntry {
  artists?: { name?: string }[]
  publishTime?: number
  tags?: string[] | string
}

function formattedDate(timestamp?: number) {
  return timestamp ? new Date(timestamp).toLocaleDateString("zh-CN") : undefined
}

export function AlbumPage() {
  const [id] = useQueryState("id", parseAsString)
  const { profile, mode, canManageLibrary, isRestoring } = useLibrary()
  const { playlistPageElements } = usePreferences()
  const showCover = useCoverVisible("list")
  const album = useQuery({
    queryKey: ["netease", "album", id, profile?.id, mode],
    enabled: Boolean(id) && !isRestoring,
    queryFn: ({ signal }) => axios.get<{ album?: Album; songs?: NeteaseSong[] }>(
      "/album",
      { params: { id: id ?? "", timestamp: Date.now() }, signal, netease: { checkCode: "catalog", noCookie: mode === "uid" } },
    ).then(({ data }) => data),
  })
  const dynamic = useQuery({
    queryKey: ["netease", "album-dynamic", id, profile?.id, mode],
    enabled: Boolean(id) && canManageLibrary && !isRestoring,
    queryFn: ({ signal }) => axios.get<{ isSub?: boolean }>(
      "/album/detail/dynamic",
      { params: { id: id ?? "", timestamp: Date.now() }, signal, netease: { checkCode: "catalog" } },
    ).then(({ data }) => data),
  })
  const info = album.data?.album
  const tracks = (album.data?.songs ?? []).map(toNeteaseTrack)
  const date = formattedDate(info?.publishTime)
  const artist = info?.artists?.map(({ name }) => name).filter(Boolean).join(" / ") || info?.artist?.name
  const tags = typeof info?.tags === "string" ? info.tags.split(";").map((tag) => tag.trim()).filter(Boolean) : info?.tags

  if (!id) return <CatalogState empty>{null}</CatalogState>
  return (
    <section className="flex flex-col gap-5">
      {!info && !album.isPending && <PageHeader title="专辑" />}
      <CatalogState pending={album.isPending} error={info ? undefined : album.error} empty={!info}
        retry={album.refetch} fallback={<>
          <ResourceHeaderSkeleton label="专辑" showCover={showCover} description={playlistPageElements.description} actions={3} />
          <ResourceSongSections id={id} type={3} loading>
            <CatalogTracks loading playAllInHeader filterable />
          </ResourceSongSections>
        </>}>
        {info && album.error && <Alert variant="destructive">
          <AlertDescription>{album.error.message}</AlertDescription>
          <AlertAction><Button variant="outline" size="sm" onClick={() => void album.refetch()}>重试</Button></AlertAction>
        </Alert>}
        {info && canManageLibrary && dynamic.error && <Alert variant="destructive">
          <AlertDescription>读取专辑收藏状态失败</AlertDescription>
          <AlertAction><Button variant="outline" size="sm" onClick={() => void dynamic.refetch()}>重试</Button></AlertAction>
        </Alert>}
        {info && <ResourceHeader
          name={info.name}
          cover={catalogCover(info)}
          showCover={showCover}
          description={playlistPageElements.description ? info.description : undefined}
          details={<>
            {playlistPageElements.creator && artist && <span>{artist}</span>}
            {playlistPageElements.time && date && <time>{date}</time>}
            <span>{tracks.length} 首</span>
            {playlistPageElements.tags && tags && <ResourceTags tags={tags} />}
          </>}
          tracks={tracks}
          actions={<>
            <LibraryResourceAction kind="albums" id={id} subscribed={dynamic.data?.isSub} />
            <ResourceActions kind="album" id={id} name={info.name} />
          </>}
        />}
        <ResourceSongSections id={id} type={3}><CatalogTracks tracks={tracks} playAllInHeader filterable /></ResourceSongSections>
      </CatalogState>
    </section>
  )
}
