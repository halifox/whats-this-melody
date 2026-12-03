'use client'
import { parseAsString, useQueryState } from "nuqs"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useSearchParams } from "next/navigation"
import { LibraryResourceAction } from "@/features/library/library-controls"
import { useLibrary } from "@/features/library/library-context"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { toNeteaseTrack, type NeteaseSong } from "@/lib/netease"
import { CatalogGrid, CatalogState, CatalogNavigation, CatalogTracks } from "./catalog-content"
import { catalogCover, type CatalogEntry } from "./catalog-model"
import { LoadMore } from "./catalog-pagination"
import { ResourceHeader } from "./resource-header"

import type { ArtistSection } from "./catalog-routes"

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

const artistTabs = { songs: "单曲", albums: "专辑", videos: "MV" } satisfies Record<ArtistSection, string>
const artistCollections = {
  songs: { endpoint: "/artist/songs", key: "songs" },
  albums: { endpoint: "/artist/album", key: "hotAlbums", kind: "album" },
  videos: { endpoint: "/artist/mv", key: "mvs", kind: "video" },
} as const
type ArtistTab = keyof typeof artistTabs

export function ArtistPage({ section = "songs" }: { section?: ArtistTab }) {
  const params = useSearchParams()
  const [id] = useQueryState("id", parseAsString)
  const { profile, mode } = useLibrary()
  const tab = section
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
      {!info && <h1 className="text-3xl font-semibold tracking-tight">歌手</h1>}
      <CatalogState pending={artist.isPending} error={artist.error} empty={!info} retry={artist.refetch}>
        {info && <ResourceHeader name={info.name} cover={catalogCover(info)} artist description={info.briefDesc}
          actions={<LibraryResourceAction kind="artists" id={id} subscribed={artist.data?.followed} />} />}
      </CatalogState>
      <CatalogNavigation root="/artist" tabs={artistTabs} query={params} />
      <CatalogState pending={collections.isPending} error={collections.isError && !pages.length ? collections.error : null}
        empty={!entries.length && !tracks.length} retry={collections.refetch}>
        {"kind" in collection ? <CatalogGrid entries={entries} kind={collection.kind} /> : <CatalogTracks tracks={tracks} />}
        <LoadMore more={collections.hasNextPage} busy={collections.isFetchingNextPage} failed={collections.isFetchNextPageError} load={collections.fetchNextPage} />
      </CatalogState>
    </section>
  )
}
