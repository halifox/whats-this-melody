"use client"

import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { parseAsString, parseAsStringLiteral, useQueryState, useQueryStates } from "nuqs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { CatalogGrid, CatalogState, CatalogTracks } from "@/features/catalog/catalog-content"
import { LoadMore } from "@/features/catalog/catalog-pagination"
import { discoverSectionTitles } from "@/features/catalog/catalog-routes"
import { FeaturedToplists, Filter, PlaylistCategoryFilter, type PlaylistCategoryGroup } from "@/features/catalog/discover-page"
import { HomePageView, type HomeSource } from "@/features/catalog/home-page"
import { useCoverVisible } from "@/features/settings/preferences"
import { CatalogNavigation } from "@/features/shell/catalog-navigation"
import { PageHeader } from "@/features/shell/page-header"
import { pageTitles } from "@/lib/page-titles"
import { field, qqDetailPath, qqEntries, QqError, qqRequest, qqTracks, record, rows, type QqData } from "./qq-api"
import { useQqAccount } from "./qq-account"
import { QqTrackActions } from "./qq-library"

type Params = Parameters<typeof qqRequest>[1]
const queryOptions = { history: "push" } as const
const searchParam = parseAsString.withDefault("")

async function readCatalog(path: string, params: Params, signal: AbortSignal) {
  try {
    return await qqRequest(path, params, signal)
  } catch (error) {
    if (error instanceof QqError && error.status === 422) return {}
    throw error
  }
}

function useCatalog(path: string, key: string, params?: Params, paging: "offset" | "page" = "offset") {
  return useInfiniteQuery({
    queryKey: ["qq", "catalog", path, key, params], initialPageParam: paging === "page" ? 1 : 0,
    retry: false, placeholderData: keepPreviousData,
    queryFn: ({ signal, pageParam }) => readCatalog(path, { ...params, [paging]: pageParam, limit: 20 }, signal),
    getNextPageParam: (last, _pages, page) => {
      const count = rows(last[key]).length
      return last.more === true && count ? page + (paging === "page" ? 1 : count) : undefined
    },
  })
}

function CatalogResults({ listing, kind, keyName, cover = true, filtered }: {
  listing: ReturnType<typeof useCatalog>
  kind: "playlist" | "artist" | "album" | "video" | "songs"
  keyName: string
  cover?: boolean
  filtered?: boolean
}) {
  const items = listing.data?.pages.flatMap((page) => rows(page[keyName])) ?? []
  const pending = listing.isPending || listing.isPlaceholderData
  const content = kind === "songs"
    ? <CatalogTracks tracks={qqTracks(items)} coverScope="new" trackActions={(track, onPlay) => <QqTrackActions track={track} onPlay={onPlay} />} />
    : <CatalogGrid entries={qqEntries(kind, items)} kind={kind} hideCover={!cover} href={(entry) => qqDetailPath(kind, entry.id)} />
  const fallback = kind === "songs" ? <CatalogTracks loading coverScope="new" />
    : <CatalogGrid kind={kind} loadingCount={6} hideCover={!cover} />
  return <CatalogState pending={pending} fallback={fallback} error={listing.data ? undefined : listing.error}
    retry={listing.refetch} empty={!items.length}>
    {content}
    <LoadMore more={!filtered && listing.hasNextPage} busy={listing.isFetchingNextPage}
      failed={listing.isFetchNextPageError} load={listing.fetchNextPage} />
  </CatalogState>
}

const homeSections = {
  playlist: { path: "recommend/playlists", dataKey: "playlists", kind: "playlist", href: "/qq/playlists" },
  artist: { path: "singer/list", dataKey: "singers", kind: "artist", href: "/qq/artists" },
  video: { path: "mv/list", dataKey: "mvs", kind: "video", href: "/qq/mvs" },
  album: { path: "recommend/new-albums", dataKey: "albums", kind: "album", href: "/qq/new" },
} as const

export function QqHome() {
  const account = useQqAccount()
  const source: HomeSource = {
    id: "qq",
    accountId: account.accountId,
    name: field(account.data?.profile.nickname, account.data?.profile.nick, account.data?.profile.name),
    title: pageTitles.home,
    sections: ["playlist", "artist", "video", "album"],
    browseHref: (section) => section in homeSections ? homeSections[section as keyof typeof homeSections].href : undefined,
    entryHref: qqDetailPath,
    load: async (section, signal) => {
      if (!(section in homeSections)) return []
      const { path, dataKey, kind } = homeSections[section as keyof typeof homeSections]
      return qqEntries(kind, (await readCatalog(path, { limit: 20 }, signal))[dataKey])
    },
  }
  return <HomePageView source={source} />
}

function filterOptions(value: unknown) {
  return rows(value).flatMap((option) => {
    const id = field(option.id)
    const label = field(option.name)
    return id && label ? [{ value: id, label }] : []
  })
}

export function QqPlaylists() {
  const [selected, setSelected] = useQueryState("category", searchParam.withOptions(queryOptions))
  const categories = useQuery({
    queryKey: ["qq", "playlist-categories"], queryFn: ({ signal }) => readCatalog("recommend/categories", {}, signal),
  })
  const list = useCatalog(selected ? "recommend/category-playlists" : "recommend/playlists", "playlists",
    { id: selected || undefined }, "page")
  const showCover = useCoverVisible("playlist")
  const groups: PlaylistCategoryGroup[] = [{ label: "", items: [{ id: "", name: "推荐" }] }]
  for (const group of rows(categories.data?.groups)) {
    const items = filterOptions(group.categories).map(({ value, label }) => ({ id: value, name: label }))
    if (items.length) groups.push({ label: field(group.name, group.id), items })
  }
  return <div className="flex min-w-0 flex-col gap-5">
    <PageHeader title={discoverSectionTitles.playlists} />
    <div className="flex flex-wrap items-center gap-2">
      <PlaylistCategoryFilter groups={groups} value={selected} onChange={(id) => void setSelected(id)} pending={categories.isPending} />
    </div>
    <CatalogState error={categories.error} retry={categories.refetch}>{null}</CatalogState>
    <CatalogResults listing={list} keyName="playlists" kind="playlist" cover={showCover} filtered={!selected} />
  </div>
}

export function QqToplists() {
  const query = useQuery({
    queryKey: ["qq", "toplists"], queryFn: ({ signal }) => readCatalog("recommend/toplists", {}, signal),
  })
  const groups = rows(query.data?.groups)
  const showCover = useCoverVisible("toplist")
  return <div className="flex min-w-0 flex-col gap-5">
    <PageHeader title={discoverSectionTitles.toplists} />
    <CatalogState pending={query.isPending} fallback={<FeaturedToplists title="排行榜" loading showCover={showCover} />}
      error={query.error} retry={query.refetch} empty={!groups.length}>
      {groups.map((group) => {
        const raw = rows(group.toplists)
        const entries = qqEntries("playlist", raw).map((entry) => ({
          ...entry,
          tracks: rows(raw.find((item) => field(item.id) === entry.id)?.preview).map((preview) => ({
            first: field(preview.title), second: field(preview.singer),
          })),
        }))
        return <FeaturedToplists key={field(group.id)} title={field(group.name)} showCover={showCover}
          entries={entries} href={(entry) => qqDetailPath("toplist", entry.id)} />
      })}
    </CatalogState>
  </div>
}

export function QqNewMusic() {
  const [{ type, area }, setFilters] = useQueryStates({
    type: parseAsStringLiteral(["0", "1"]).withDefault("0"), area: searchParam,
  }, queryOptions)
  const songs = type === "1"
  const keyName = songs ? "songs" : "albums"
  const listing = useCatalog(`recommend/new-${keyName}`, keyName, { area: area || undefined })
  const options = [{ value: "", label: "全部" }, ...filterOptions(listing.data?.pages[0]?.areas)]
  const showCover = useCoverVisible("new")
  return <div className="flex min-w-0 flex-col gap-5">
    <PageHeader title={discoverSectionTitles.new} />
    <div className="flex flex-wrap gap-2">
      <CatalogNavigation root="/qq/new" tabs={{ "0": "新碟上架", "1": "新歌速递" }} active={type}
        label="新音乐类型" queryTab={{ name: "type", defaultValue: "0" }} />
      {options.length > 1 && <ToggleGroup aria-label="地区" variant="outline" size="sm" className="max-w-full flex-wrap" value={[area]}
        onValueChange={([next]) => { if (next !== undefined) void setFilters({ area: next }) }}>
        {options.map(({ value, label }) => <ToggleGroupItem key={value} value={value}>{label}</ToggleGroupItem>)}
      </ToggleGroup>}
    </div>
    <CatalogResults listing={listing} keyName={keyName} kind={songs ? "songs" : "album"} cover={showCover} />
  </div>
}

function TagFilters({ tags, groups, values, change }: {
  tags: QqData
  groups: ReadonlyArray<readonly [string, string]>
  values: Record<string, string>
  change: (key: string, value: string) => void
}) {
  return <div className="flex flex-wrap items-center gap-2 empty:hidden">
    {groups.map(([key, label]) => {
      const options = filterOptions(tags[key])
      if (!options.length) return null
      const value = values[key] || options.find((option) => option.label === "全部")?.value || options[0].value
      return <Filter key={key} label={label} value={value} options={options} onChange={(value) => change(key, value)} />
    })}
  </div>
}

export function QqArtists() {
  const [filters, setFilters] = useQueryStates({ area: searchParam, sex: searchParam, genre: searchParam, index: searchParam }, queryOptions)
  const listing = useCatalog("singer/list", "singers", filters)
  return <div className="flex min-w-0 flex-col gap-5">
    <PageHeader title={discoverSectionTitles.artists} />
    <TagFilters tags={record(listing.data?.pages[0]?.tags)} groups={[
      ["area", "歌手地区"], ["sex", "歌手类型"], ["genre", "曲风"], ["index", "歌手首字母"],
    ]} values={filters} change={(key, value) => void setFilters({ [key]: value })} />
    <CatalogResults listing={listing} keyName="singers" kind="artist" />
  </div>
}

export function QqMvs() {
  const [filters, setFilters] = useQueryStates({ area: searchParam, version: searchParam }, queryOptions)
  const listing = useCatalog("mv/list", "mvs", filters)
  return <div className="flex min-w-0 flex-col gap-5">
    <PageHeader title={discoverSectionTitles.mvs} />
    <TagFilters tags={record(listing.data?.pages[0]?.tags)} groups={[["area", "MV 地区"], ["version", "MV 类型"]]}
      values={filters} change={(key, value) => void setFilters({ [key]: value })} />
    <CatalogResults listing={listing} keyName="mvs" kind="video" />
  </div>
}
