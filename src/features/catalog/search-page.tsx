'use client'

import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useContext } from "react"
import Link from "next/link"
import { useSearchParams, usePathname } from "next/navigation"
import { parseAsString, useQueryState } from "nuqs"

import { Button } from "@/components/ui/button"
import { LibraryContext } from "@/features/library/library-context"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { toNeteaseTrack, type NeteaseSong } from "@/lib/netease"

import { CatalogGrid, CatalogState, CatalogTabs, CatalogTracks, Cover } from "./catalog-content"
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

  return (
    <section className="flex flex-col gap-5">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">搜索「{keyword}」</h1>
        {typeof total === "number" && <p className="mt-1 text-sm text-muted-foreground">共 {total.toLocaleString()} 个结果</p>}
      </header>
      <CatalogTabs root="/search" tabs={tabs} query={searchParams} />
      {category === "songs" && Boolean(matches.data?.length) && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">相关歌手与专辑</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {matches.data?.map(({ entry, kind, description }) => (
              <li key={`${kind}-${entry.id}`}>
                <Link href={catalogHref(kind, entry.id)} className="flex min-w-0 items-center gap-3 rounded-lg border p-2 hover:bg-muted">
                  <Cover url={catalogCover(entry)} className={`size-10 ${kind === "artist" ? "rounded-full" : "rounded-md"}`} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{entry.name}</span>
                    <span className="text-xs text-muted-foreground">{description}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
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
    </section>
  )
}
