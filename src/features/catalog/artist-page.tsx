'use client'
import { PageHeader } from "@/features/shell/page-header"
import { CatalogNavigation } from "@/features/shell/catalog-navigation"
import Link from "next/link"
import { parseAsString, useQueryState } from "nuqs"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useSearchParams } from "next/navigation"
import { LibraryResourceAction } from "@/features/library/library-controls"
import { useLibrary } from "@/features/library/library-context"
import { useCoverVisible } from "@/features/settings/preferences"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { toNeteaseTrack, type NeteaseSong } from "@/features/netease/tracks"
import { CatalogGrid, CatalogState, CatalogTracks } from "./catalog-content"
import { catalogCover, type CatalogEntry } from "./catalog-model"
import { LoadMore } from "./catalog-pagination"
import { ResourceActions } from "./resource-actions"
import { ResourceHeader, ResourceHeaderSkeleton } from "./resource-header"

import type { ArtistSection } from "./catalog-routes"

interface Artist extends CatalogEntry {
  briefDesc?: string
  alias?: string[]
  transNames?: string[]
  identifyTag?: string[]
  musicSize?: number
  albumSize?: number
  mvSize?: number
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
  const { profile, mode, isRestoring } = useLibrary()
  const showCover = useCoverVisible("artistDetail")
  const tab = section
  const collection = artistCollections[tab]
  const artist = useQuery({
    queryKey: ["netease", "artist", id, profile?.id, mode],
    enabled: Boolean(id) && !isRestoring,
    queryFn: async ({ signal }) => {
      const { data } = await axios.get<{ data?: { artist?: Artist; followed?: boolean; identify?: { imageDesc?: string } } }>(
        "/artist/detail",
        { params: { id: id ?? "" }, signal, netease: { checkCode: "catalog", noCookie: mode === "uid" } },
      )
      return data.data ?? null
    },
  })
  const collections = useInfiniteQuery({
    queryKey: ["netease", "artist", id, tab, profile?.id, mode],
    enabled: Boolean(id) && !isRestoring,
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) => axios.get<{
      songs?: NeteaseSong[]
      hotAlbums?: CatalogEntry[]
      mvs?: CatalogEntry[]
      more?: boolean
      hasMore?: boolean
    }>(
      collection.endpoint,
      { params: { id: id ?? "", limit: 50, offset: pageParam, order: tab === "songs" ? "hot" : undefined }, signal, netease: { checkCode: "catalog", noCookie: mode === "uid" } },
    ).then(({ data }) => data),
    getNextPageParam: (page, _pages, offset) => (page.more || page.hasMore) && page[collection.key]?.length ? offset + 50 : undefined,
  })
  const info = artist.data?.artist
  const names = [...new Set([...(info?.alias ?? []), ...(info?.transNames ?? [])])].filter((name) => name && name !== info?.name)
  const identity = artist.data?.identify?.imageDesc || info?.identifyTag?.join(" / ")
  const counts = { songs: info?.musicSize, albums: info?.albumSize, videos: info?.mvSize }
  const pages = collections.data?.pages ?? []
  const tracks = pages.flatMap(({ songs }) => songs ?? []).map(toNeteaseTrack)
  const entries = tab === "songs" ? [] : pages.flatMap((page) => page[artistCollections[tab].key] ?? [])

  if (!id) return <CatalogState empty>{null}</CatalogState>
  return (
    <section className="flex flex-col gap-5">
      {!info && !artist.isPending && <PageHeader title="歌手" />}
      <CatalogState pending={artist.isPending} fallback={<ResourceHeaderSkeleton label="歌手" showCover={showCover} description actions={2} />} error={artist.error} empty={!info} retry={artist.refetch}>
        {info && <ResourceHeader name={info.name} cover={catalogCover(info)} showCover={showCover} artist
          description={info.description || info.briefDesc}
          details={<>
            {names.length > 0 && <span>{names.join(" / ")}</span>}
            {identity && <span>{identity}</span>}
            {(Object.keys(artistTabs) as ArtistTab[]).map((section) => <Link key={section}
              href={`/wyy/artist/${section}?${params}`} className="hover:underline">{artistTabs[section]} {counts[section] ?? 0}</Link>)}
          </>}
          actions={<>
            <LibraryResourceAction kind="artists" id={id} subscribed={artist.data?.followed} />
            <ResourceActions kind="artist" id={id} name={info.name} />
          </>} />}
      </CatalogState>
      <CatalogNavigation root="/artist" tabs={artistTabs} active={tab} query={params} />
      <CatalogState pending={collections.isPending} fallback={"kind" in collection ? <CatalogGrid kind={collection.kind} loadingCount={6} /> : <CatalogTracks loading />} error={collections.isError && !pages.length ? collections.error : null}
        empty={!entries.length && !tracks.length} retry={collections.refetch}>
        {"kind" in collection ? <CatalogGrid entries={entries} kind={collection.kind} /> : <CatalogTracks tracks={tracks} />}
        <LoadMore more={collections.hasNextPage} busy={collections.isFetchingNextPage} failed={collections.isFetchNextPageError} load={collections.fetchNextPage} />
      </CatalogState>
    </section>
  )
}
