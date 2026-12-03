'use client'
import { parseAsString, useQueryState } from "nuqs"
import { useQuery } from "@tanstack/react-query"
import { LibraryResourceAction } from "@/features/library/library-controls"
import { useLibrary } from "@/features/library/library-context"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { toNeteaseTrack, type NeteaseSong } from "@/lib/netease"
import { CatalogState, CatalogTracks } from "./catalog-content"
import { catalogCover, type CatalogEntry } from "./catalog-model"
import { ResourceHeader, ResourceCommentLink } from "./resource-header"

interface Resource extends CatalogEntry {
  briefDesc?: string
  description?: string
  tags?: string[]
  creator?: { nickname?: string; userId?: string | number }
  userId?: string | number
  publishTime?: number
  createTime?: number
  privacy?: number
}

function formattedDate(timestamp?: number) {
  return timestamp ? new Date(timestamp).toLocaleDateString("zh-CN") : undefined
}

export function AlbumPage() {
  const [id] = useQueryState("id", parseAsString)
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
      {!info && <h1 className="text-3xl font-semibold tracking-tight">专辑</h1>}
      <CatalogState pending={album.isPending} error={album.error} empty={!info} retry={album.refetch}>
        {info && <ResourceHeader
          name={info.name}
          cover={catalogCover(info)}
          description={info.description}
          details={<>{info.artist?.name && <span>{info.artist.name}</span>}{date && <time>{date}</time>}<span>{tracks.length} 首</span></>}
          actions={<><LibraryResourceAction kind="albums" id={id} subscribed={dynamic.data?.isSub} /><ResourceCommentLink id={id} type={3} /></>}
        />}
        <CatalogTracks key={id} tracks={tracks} filterable />
      </CatalogState>
    </section>
  )
}
