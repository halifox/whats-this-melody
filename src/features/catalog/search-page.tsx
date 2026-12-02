'use client'

import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { ChevronRightIcon } from "lucide-react"
import { useContext } from "react"
import Link from "next/link"
import { useSearchParams, usePathname } from "next/navigation"
import { parseAsString, useQueryState } from "nuqs"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { LibraryContext } from "@/features/library/library-context"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { toNeteaseTrack, type NeteaseSong } from "@/lib/netease"

import { ArtistAvatar, CatalogGrid, CatalogState, CatalogNavigation, CatalogTracks, Cover } from "./catalog-content"
import { catalogCover, catalogHref, type CatalogEntry } from "./catalog-model"

const searchTypes = {
  songs: { label: "单曲", type: 1, entries: "songs", count: "songCount" },
  playlists: { label: "歌单", type: 1000, entries: "playlists", count: "playlistCount", kind: "playlist" },
  artists: { label: "歌手", type: 100, entries: "artists", count: "artistCount", kind: "artist" },
  albums: { label: "专辑", type: 10, entries: "albums", count: "albumCount", kind: "album" },
  videos: { label: "MV", type: 1004, entries: "mvs", count: "mvCount", kind: "video" },
  radios: { label: "播客", type: 1009, entries: "djRadios", count: "djRadiosCount", kind: "radio" },
} as const

type Category = keyof typeof searchTypes
type SearchResponse = {
  result?: Partial<Record<"songs", NeteaseSong[]>> &
    Partial<Record<Exclude<typeof searchTypes[Category]["entries"], "songs">, CatalogEntry[]>> &
    Partial<Record<typeof searchTypes[Category]["count"], number>> &
    { hasMore?: boolean }
}

const limit = 50
const tabs = Object.fromEntries(Object.entries(searchTypes).map(([key, { label }]) => [key, label]))

export function SearchPage() {
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const [rawKeyword] = useQueryState("keyword", parseAsString)
  const keyword = rawKeyword?.trim() ?? ""
  const segment = pathname.split("/")[2]
  const category = Object.hasOwn(searchTypes, segment) ? segment as Category : "songs"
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

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 break-words font-heading text-3xl font-semibold tracking-tight">搜索「{keyword}」</h1>
        {typeof total === "number" && <Badge variant="secondary">共 {total.toLocaleString()} 个结果</Badge>}
      </header>
      <CatalogNavigation root="/search" tabs={tabs} query={searchParams} />
      <div className={cn("grid items-start gap-5", related.length > 0 && "xl:grid-cols-[minmax(0,1fr)_16rem]")}>
        {related.length > 0 && (
          <aside className="xl:order-last">
            <Card size="sm">
              <CardHeader><CardTitle><h2>相关歌手与专辑</h2></CardTitle></CardHeader>
              <CardContent>
                <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                  {related.map(({ entry, kind, description }) => (
                    <li key={`${kind}-${entry.id}`} className="min-w-0">
                      <Item variant="muted" size="sm" render={<Link href={catalogHref(kind, entry.id)} />}>
                        <ItemMedia>
                          {kind === "artist"
                            ? <ArtistAvatar url={catalogCover(entry)} />
                            : <Cover url={catalogCover(entry)} className="size-8 rounded-md" />}
                        </ItemMedia>
                        <ItemContent className="min-w-0">
                          <ItemTitle className="min-w-0"><span className="truncate">{entry.name}</span></ItemTitle>
                          <ItemDescription>{description}</ItemDescription>
                        </ItemContent>
                        <ItemActions><ChevronRightIcon className="size-4" aria-hidden /></ItemActions>
                      </Item>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </aside>
        )}
        <div className="flex min-w-0 flex-col gap-4">
          <CatalogState pending={results.isPending} error={results.isError && !pages.length ? results.error : null} empty={!tracks.length && !entries.length} retry={results.refetch}>
            {"kind" in selected
              ? <CatalogGrid entries={entries} kind={selected.kind} />
              : <CatalogTracks tracks={tracks} />}
            {results.hasNextPage && (
              <div className="flex justify-center">
                <Button variant="outline" disabled={results.isFetchingNextPage} onClick={() => void results.fetchNextPage()}>
                  {results.isFetchingNextPage ? "正在加载" : results.isFetchNextPageError ? "重试加载" : "加载更多"}
                </Button>
              </div>
            )}
          </CatalogState>
        </div>
      </div>
    </section>
  )
}
