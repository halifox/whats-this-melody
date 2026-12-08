'use client'

import { SkeletonLine } from "@/components/ui/skeleton-line"
import { PageHeader } from "@/features/shell/page-header"
import { CatalogNavigation } from "@/features/shell/catalog-navigation"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { ChevronRightIcon } from "lucide-react"
import { useContext } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { parseAsString, useQueryState } from "nuqs"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import { cn } from "cn"
import { LibraryContext } from "@/features/library/library-context"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { toNeteaseTrack, type NeteaseSong } from "@/features/netease/tracks"

import { Skeleton } from "@/components/ui/skeleton"
import { ArtistAvatar, CatalogGrid, CatalogState, CatalogTracks, Cover } from "./catalog-content"
import { LoadMore } from "./catalog-pagination"
import { catalogCover, catalogHref, type CatalogEntry } from "./catalog-model"

import type { SearchSection } from "./catalog-routes"

const searchTypes = {
  songs: { label: "单曲", type: 1, entries: "songs", count: "songCount" },
  playlists: { label: "歌单", type: 1000, entries: "playlists", count: "playlistCount", kind: "playlist" },
  artists: { label: "歌手", type: 100, entries: "artists", count: "artistCount", kind: "artist" },
  albums: { label: "专辑", type: 10, entries: "albums", count: "albumCount", kind: "album" },
  videos: { label: "MV", type: 1004, entries: "mvs", count: "mvCount", kind: "video" },
  radios: { label: "播客", type: 1009, entries: "djRadios", count: "djRadiosCount", kind: "radio" },
} as const satisfies Record<SearchSection, unknown>

type Category = keyof typeof searchTypes
type SearchResponse = {
  result?: Partial<Record<"songs", NeteaseSong[]>> &
    Partial<Record<Exclude<typeof searchTypes[Category]["entries"], "songs">, CatalogEntry[]>> &
    Partial<Record<typeof searchTypes[Category]["count"], number>> &
    { hasMore?: boolean }
}

const limit = 50
const tabs = Object.fromEntries(Object.entries(searchTypes).map(([key, { label }]) => [key, label]))

export type RelatedMatch = { entry: CatalogEntry; kind: "artist" | "album"; description: string; href?: string }

function RelatedCatalogItem({ match }: { match?: RelatedMatch }) {
  const cover = match && catalogCover(match.entry)
  return <Item variant="muted" size="sm" render={match ? <Link href={match.href ?? catalogHref(match.kind, match.entry.id)} /> : undefined}>
    <ItemMedia>
      {!match ? <Skeleton className="size-8 rounded-sm" />
        : match.kind === "artist" ? <ArtistAvatar url={cover} className="rounded-sm" />
        : <Cover url={cover} className="size-8 rounded-sm" />}
    </ItemMedia>
    <ItemContent className="min-w-0">
      <ItemTitle className="block h-[2lh] w-full min-w-0 line-clamp-none">
        {match ? <span className="line-clamp-2 wrap-anywhere">{match.entry.name}</span> : <SkeletonLine className="w-3/5" />}
      </ItemTitle>
      <ItemDescription>{match ? match.description : <SkeletonLine className="w-8" />}</ItemDescription>
    </ItemContent>
    <ItemActions>{match ? <ChevronRightIcon aria-hidden /> : <Skeleton className="size-4" />}</ItemActions>
  </Item>
}

export function RelatedCatalogResults({ pending, matches }: { pending: boolean; matches: RelatedMatch[] }) {
  if (!pending && !matches.length) return null
  return <aside aria-busy={pending || undefined}>
    <Card size="sm">
      <CardHeader><CardTitle><h2>相关歌手与专辑</h2></CardTitle></CardHeader>
      <CardContent>
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
          {pending && [0, 1, 2, 3].map((index) => <li key={index} aria-hidden="true"><RelatedCatalogItem /></li>)}
          {matches.map((match) => <li key={`${match.kind}-${match.entry.id}`} className="min-w-0"><RelatedCatalogItem match={match} /></li>)}
        </ul>
      </CardContent>
    </Card>
  </aside>
}

export function SearchPage({ section = "songs" }: { section?: Category }) {
  const searchParams = useSearchParams()
  const [rawKeyword] = useQueryState("keyword", parseAsString)
  const keyword = rawKeyword?.trim() ?? ""
  const category = section
  const selected = searchTypes[category]
  const library = useContext(LibraryContext)
  const account = library?.profile?.id
  const mode = library?.mode

  const results = useInfiniteQuery({
    queryKey: ["netease", "search", category, keyword, account, mode],
    enabled: Boolean(keyword),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => axios.get<SearchResponse>(
      "/cloudsearch",
      { params: { keywords: keyword, type: selected.type, limit, offset: pageParam }, signal, netease: { checkCode: "catalog" } },
    ).then(({ data }) => data),
    getNextPageParam: ({ result }, _pages, offset) => {
      if (!result?.[selected.entries]?.length) return undefined
      const next = offset + limit
      return result.hasMore || (result[selected.count] ?? 0) > next ? next : undefined
    },
  })

  const matches = useQuery({
    queryKey: ["netease", "search-multimatch", keyword, account, mode],
    enabled: Boolean(keyword) && category === "songs",
    retry: false,
    queryFn: async ({ signal }) => {
      const { data: response } = await axios.get<{ result?: { artist?: CatalogEntry[]; album?: CatalogEntry[] } }>(
        "/search/multimatch",
        { params: { keywords: keyword }, signal, netease: { checkCode: "catalog" } },
      )
      return [
        ...(response.result?.artist ?? []).slice(0, 2).map((entry) => ({ entry, kind: "artist" as const, description: "歌手" })),
        ...(response.result?.album ?? []).slice(0, 2).map((entry) => ({ entry, kind: "album" as const, description: "专辑" })),
      ]
    },
  })

  if (!keyword) return <CatalogState empty>{null}</CatalogState>

  const pages = results.data?.pages ?? []
  const tracks = pages.flatMap(({ result }) => result?.songs ?? []).map(toNeteaseTrack)
  const entries = category === "songs" ? [] : pages.flatMap(({ result }) => result?.[searchTypes[category].entries] ?? [])
  const total = pages[0]?.result?.[selected.count]

  const related = category === "songs" ? matches.data ?? [] : []
  const relatedPending = category === "songs" && matches.isPending
  const pending = results.isPending || relatedPending

  return (
    <section className="flex flex-col gap-5">
      <PageHeader title={`搜索「${keyword}」`} description={<span className="min-h-5">{typeof total === "number" && `共 ${total.toLocaleString()} 个结果`}</span>} />
      <CatalogNavigation root="/search" tabs={tabs} active={category} query={searchParams} />
      <div className={cn("grid items-start gap-5", category === "songs" && "xl:grid-cols-[minmax(0,1fr)_16rem]")}>

        <div className="flex min-w-0 flex-col gap-4">
          <CatalogState pending={pending} fallback={"kind" in selected ? <CatalogGrid kind={selected.kind} loadingCount={6} /> : <CatalogTracks loading />} error={results.isError && !pages.length ? results.error : null} empty={!tracks.length && !entries.length} retry={results.refetch}>
            {"kind" in selected
              ? <CatalogGrid entries={entries} kind={selected.kind} />
              : <CatalogTracks tracks={tracks} />}
            <LoadMore more={results.hasNextPage} busy={results.isFetchingNextPage} failed={results.isFetchNextPageError} load={results.fetchNextPage} />
          </CatalogState>
        </div>
        <RelatedCatalogResults pending={relatedPending} matches={related} />
      </div>
    </section>
  )
}
