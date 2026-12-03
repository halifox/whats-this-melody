'use client'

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
import { neteaseAxios as axios } from "@/lib/browser-http"
import { toNeteaseTrack, type NeteaseSong } from "@/lib/netease"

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
  const pending = results.isPending || (category === "songs" && matches.isPending)

  return (
    <section className="flex flex-col gap-5">
      <PageHeader title={`搜索「${keyword}」`} description={<span className="min-h-5">{typeof total === "number" && `共 ${total.toLocaleString()} 个结果`}</span>} />
      <CatalogNavigation root="/search" tabs={tabs} active={category} query={searchParams} />
      <div className={cn("grid items-start gap-5", related.length > 0 && "xl:grid-cols-[minmax(0,1fr)_16rem]")}>

        <div className="flex min-w-0 flex-col gap-4">
          <CatalogState pending={pending} error={results.isError && !pages.length ? results.error : null} empty={!tracks.length && !entries.length} retry={results.refetch}>
            {"kind" in selected
              ? <CatalogGrid entries={entries} kind={selected.kind} />
              : <CatalogTracks tracks={tracks} />}
            <LoadMore more={results.hasNextPage} busy={results.isFetchingNextPage} failed={results.isFetchNextPageError} load={results.fetchNextPage} />
          </CatalogState>
        </div>
        {related.length > 0 && (
          <aside>
            <Card size="sm">
              <CardHeader><CardTitle><h2>相关歌手与专辑</h2></CardTitle></CardHeader>
              <CardContent>
                <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                  {related.map(({ entry, kind, description }) => (
                    <li key={`${kind}-${entry.id}`} className="min-w-0">
                      <Item variant="muted" size="sm" render={<Link href={catalogHref(kind, entry.id)} />}>
                        <ItemMedia>
                          {kind === "artist"
                            ? <ArtistAvatar url={catalogCover(entry)} className="rounded-sm" />
                            : <Cover url={catalogCover(entry)} className="size-8 rounded-sm" />}
                        </ItemMedia>
                        <ItemContent className="min-w-0">
                          <ItemTitle className="min-w-0"><span className="line-clamp-2 wrap-anywhere">{entry.name}</span></ItemTitle>
                          <ItemDescription>{description}</ItemDescription>
                        </ItemContent>
                        <ItemActions><ChevronRightIcon aria-hidden /></ItemActions>
                      </Item>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </aside>
        )}
      </div>
    </section>
  )
}
