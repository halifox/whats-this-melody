'use client'

import { SkeletonLine } from "@/components/ui/skeleton-line"
import { PageHeader } from "@/features/shell/page-header"
import { CatalogNavigation } from "@/features/shell/catalog-navigation"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { Flame } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { createParser, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs"

import { Button } from "@/components/ui/button"
import {
  Combobox, ComboboxCollection, ComboboxContent, ComboboxEmpty, ComboboxGroup, ComboboxInput,
  ComboboxItem, ComboboxLabel, ComboboxList, ComboboxSeparator,
} from "@/components/ui/combobox"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCoverVisible } from "@/features/settings/preferences"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { toNeteaseTrack, type NeteaseSong } from "@/features/netease/tracks"

import { CatalogCard, CatalogCardSkeleton, CatalogGrid, CatalogState, CatalogTracks, type CatalogEntry } from "./catalog-content"
import { LoadMore } from "./catalog-pagination"

import { HomeRecommendations } from "./home-page"

import { discoverSectionTitles, type DiscoverSection } from "./catalog-routes"

const perPage = 50

const filterHistory = { history: "push", clearOnDefault: false } as const
const indexParser = createParser({
  parse: (value) => {
    const index = Number(value)
    return Number.isInteger(index) ? index : null
  },
  serialize: String,
}).withDefault(0)

export function Filter<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: Value; label: string }[]
  value: Value
  onChange: (value: Value) => void
}) {
  return (
    <Combobox items={options} value={options.find((option) => option.value === value) ?? null}
      itemToStringLabel={(item) => item.label} onValueChange={(next) => { if (next) onChange(next.value) }}>
      <ComboboxInput className="w-40 min-w-0 max-w-full" aria-label={label} placeholder={label} />
      <ComboboxContent><ComboboxEmpty>没有匹配的选项</ComboboxEmpty><ComboboxList>
        {(item: (typeof options)[number]) => <ComboboxGroup key={item.value}><ComboboxItem value={item}>{item.label}</ComboboxItem></ComboboxGroup>}
      </ComboboxList></ComboboxContent>
    </Combobox>
  )
}

type PlaylistCategory = { name: string; id?: string; category?: number; hot?: boolean }
export type PlaylistCategoryGroup = { label: string; items: PlaylistCategory[] }
type PlaylistCategories = { categories?: Record<string, string>; sub?: PlaylistCategory[]; tags?: PlaylistCategory[] }

export function PlaylistCategoryFilter({ groups, value, onChange, pending }: {
  groups: PlaylistCategoryGroup[]
  value: string
  onChange: (value: string) => void
  pending: boolean
}) {
  const categoryValue = (item: PlaylistCategory) => item.id ?? item.name
  const selected = groups.flatMap(({ items }) => items).find((item) => categoryValue(item) === value)
  return (
    <Combobox items={groups} value={selected ?? null} itemToStringLabel={(item) => item.name}
      itemToStringValue={categoryValue} onValueChange={(next) => { if (next) onChange(categoryValue(next)) }}>
      <ComboboxInput className="w-40 min-w-0 max-w-full" aria-label="歌单分类" placeholder="歌单分类" aria-busy={pending} />
      <ComboboxContent>
        <ComboboxEmpty>没有匹配的选项</ComboboxEmpty>
        <ComboboxList>
          {(group: PlaylistCategoryGroup, index: number) => (
            <ComboboxGroup key={group.label} items={group.items}>
              {index > 0 && <ComboboxSeparator />}
              {group.label && <ComboboxLabel>{group.label}</ComboboxLabel>}
              <ComboboxCollection>
                {(item: PlaylistCategory) => (
                  <ComboboxItem value={item} key={categoryValue(item)}>
                    {item.name}
                    {item.hot && <Flame aria-label="热门分类" className="text-muted-foreground" />}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

function DiscoverPlaylists() {
  const coverVisible = useCoverVisible("playlist")
  const [{ cat, hq }, setFilters] = useQueryStates({
    cat: parseAsString.withDefault("全部"),
    hq: parseAsStringLiteral(["true", "false"]).withDefault("false"),
  }, filterHistory)
  const category = !cat || cat === "全部歌单" ? "全部" : cat
  const highQuality = hq === "true"
  const categories = useQuery({
    queryKey: ["netease", "playlist-categories", highQuality],
    queryFn: async ({ signal }) => {
      const { data } = await axios.get<PlaylistCategories>(
        highQuality ? "/playlist/highquality/tags" : "/playlist/catlist",
        { signal, netease: { checkCode: "catalog" } },
      )
      return data
    },
  })
  const lists = useInfiniteQuery({
    queryKey: ["netease", "discover-playlists", category, highQuality],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => axios.get<{ playlists?: (CatalogEntry & { updateTime: number })[]; more?: boolean; total?: number }>(
      highQuality ? "/top/playlist/highquality" : "/top/playlist",
      { params: { cat: category, limit: perPage, ...(highQuality ? { before: pageParam || undefined } : { offset: pageParam }) }, signal, netease: { checkCode: "catalog" } },
    ).then(({ data }) => data),
    getNextPageParam: ({ playlists, more, total }, _pages, param) => {
      if (!playlists?.length) return undefined
      if (!highQuality) return more || param + perPage < (total ?? 0) ? param + perPage : undefined
      const cursor = playlists.at(-1)?.updateTime
      return more && cursor && cursor !== param ? cursor : undefined
    },
  })
  const entries = lists.data?.pages.flatMap((page) => page.playlists ?? []) ?? []
  const options = (categories.data?.tags ?? categories.data?.sub ?? []).filter(({ name }) => name !== "全部" && name !== "全部歌单")
  const groupNames = categories.data?.categories ?? {}
  const groups: PlaylistCategoryGroup[] = [{ label: "", items: [{ name: "全部" }] }]
  if (category !== "全部" && !options.some(({ name }) => name === category)) groups[0].items.push({ name: category })
  for (const [id, label] of Object.entries(groupNames)) {
    const items = options.filter((entry) => entry.category === Number(id))
    if (items.length) groups.push({ label, items })
  }
  const others = options.filter(({ category }) => category == null || !(category in groupNames))
  if (others.length) groups.push({ label: highQuality ? "精品分类" : "其他分类", items: others })

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <PlaylistCategoryFilter groups={groups} value={category} pending={categories.isPending} onChange={(value) => void setFilters({ cat: value, hq })} />
        <Button variant={highQuality ? "default" : "outline"} aria-pressed={highQuality}
          onClick={() => void setFilters({ cat: "全部", hq: highQuality ? "false" : "true" })}>精品歌单</Button>
      </div>
      <CatalogState error={categories.error} retry={categories.refetch}>{null}</CatalogState>
      <CatalogState pending={lists.isPending} fallback={<CatalogGrid kind="playlist" loadingCount={6} hideCover={!coverVisible} />} error={lists.isError && !entries.length ? lists.error : null} empty={!entries.length} retry={lists.refetch}>
        <CatalogGrid entries={entries} kind="playlist" hideCover={!coverVisible} />
        <LoadMore more={lists.hasNextPage} busy={lists.isFetchingNextPage} failed={lists.isFetchNextPageError} load={lists.fetchNextPage} />
      </CatalogState>
    </>
  )
}

export function FeaturedToplists({ title, entries = [], loading, showCover, href }: {
  title: string
  entries?: (CatalogEntry & { tracks?: { first: string; second: string }[] })[]
  loading?: boolean
  showCover: boolean
  href?: (entry: CatalogEntry) => string
}) {
  const previewClass = "flex min-w-0 list-decimal flex-col gap-1 pl-5 text-sm text-muted-foreground"
  return <section className="@container flex flex-col gap-3" aria-busy={loading || undefined}>
    <h2 className="text-xl font-semibold">{title}</h2>
    {loading && <span role="status" className="sr-only">正在加载排行榜</span>}
    <ul className="grid grid-cols-2 gap-3 @xl:grid-cols-3 @4xl:grid-cols-5" aria-hidden={loading || undefined}>
      {loading ? Array.from({ length: 4 }, (_, index) => <li key={index} className="min-w-0">
        <CatalogCardSkeleton kind="playlist" coverVisible={showCover}>
          <div className={previewClass}>{[0, 1, 2].map((row) => <SkeletonLine key={row} className="w-4/5" />)}</div>
        </CatalogCardSkeleton>
      </li>) : entries.map((entry) => <li key={entry.id} className="min-w-0">
        <CatalogCard entry={entry} kind="playlist" coverVisible={showCover} detailHref={href?.(entry)}>
          {!!entry.tracks?.length && <ol className={previewClass}>
            {entry.tracks.slice(0, 3).map(({ first, second }, index) => <li className="min-w-0" key={index}>
              <span className="block truncate">{[first, second].filter(Boolean).join(" · ")}</span>
            </li>)}
          </ol>}
        </CatalogCard>
      </li>)}
    </ul>
  </section>
}

function DiscoverToplists() {
  const coverVisible = useCoverVisible("toplist")
  const top = useQuery({
    queryKey: ["netease", "toplists"],
    queryFn: ({ signal }) => axios.get<{ list?: (CatalogEntry & { ToplistType?: string; tracks?: { first: string; second: string }[] })[] }>(
      "/toplist/detail",
      { signal, netease: { checkCode: "catalog" } },
    ).then(({ data }) => data),
  })
  const entries = top.data?.list ?? []
  const official = entries.filter((entry) => entry.ToplistType !== undefined)
  const other = entries.filter((entry) => entry.ToplistType === undefined)


  return (
    <CatalogState pending={top.isPending} fallback={<FeaturedToplists title="官方榜" loading showCover={coverVisible} />}
      error={top.error} empty={!entries.length} retry={top.refetch}>
      {official.length > 0 && <FeaturedToplists title="官方榜" entries={official} showCover={coverVisible} />}
      {other.length > 0 && <section className="flex flex-col gap-3"><h2 className="text-xl font-semibold">精选榜</h2><CatalogGrid entries={other} kind="playlist" hideCover={!coverVisible} /></section>}
    </CatalogState>
  )
}

const artistTypes = [
  { label: "全部", area: -1, type: -1 },
  ...([["华语", 7], ["欧美", 96], ["日本", 8], ["韩国", 16]] as const).flatMap(([areaName, area]) => [
    { label: areaName, area, type: -1 },
    { label: `${areaName}男歌手`, area, type: 1 },
    { label: `${areaName}女歌手`, area, type: 2 },
    { label: `${areaName}组合`, area, type: 3 },
  ]),
  { label: "其他", area: 0, type: -1 },
]
const initials = [
  { label: "热门", value: "-1" },
  ...Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ", (letter) => ({ label: letter, value: letter })),
  { label: "#", value: "0" },
]

function DiscoverArtists() {
  const [{ type: requestedType, initial: requestedInitial }, setFilters] = useQueryStates({
    type: indexParser,
    initial: createParser({ parse: (value) => value.toUpperCase(), serialize: String }).withDefault("-1"),
  }, filterHistory)
  const typeIndex = artistTypes[requestedType] ? requestedType : 0
  const { area, type } = artistTypes[typeIndex]
  const initial = initials.find(({ value }) => value === requestedInitial)?.value ?? "-1"
  const artists = useInfiniteQuery({
    queryKey: ["netease", "discover-artists", area, type, initial],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => axios.get<{ artists?: CatalogEntry[]; more?: boolean }>(
      "/artist/list",
      { params: { area, type, initial, offset: pageParam, limit: perPage }, signal, netease: { checkCode: "catalog" } },
    ).then(({ data }) => data),
    getNextPageParam: ({ artists, more }, _pages, offset) => more && artists?.length ? offset + perPage : undefined,
  })
  const entries = artists.data?.pages.flatMap((page) => page.artists ?? []) ?? []

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Filter label="歌手地区和类型" value={String(typeIndex)}
          options={artistTypes.map(({ label }, index) => ({ label, value: String(index) }))}
          onChange={(next) => void setFilters({ initial, type: Number(next) })} />
        <Filter label="歌手首字母" value={initial} options={initials}
          onChange={(next) => void setFilters({ initial: next, type: typeIndex })} />
      </div>
      <CatalogState pending={artists.isPending} fallback={<CatalogGrid kind="artist" loadingCount={6} />} error={artists.isError && !entries.length ? artists.error : null} empty={!entries.length} retry={artists.refetch}>
        <CatalogGrid entries={entries} kind="artist" />
        <LoadMore more={artists.hasNextPage} busy={artists.isFetchingNextPage} failed={artists.isFetchNextPageError} load={artists.fetchNextPage} />
      </CatalogState>
    </>
  )
}

const newRegions = [
  { name: "全部", album: "ALL", song: 0 },
  { name: "华语", album: "ZH", song: 7 },
  { name: "欧美", album: "EA", song: 96 },
  { name: "韩国", album: "KR", song: 16 },
  { name: "日本", album: "JP", song: 8 },
]

const newMusicTabs = { "0": "新碟上架", "1": "新歌速递" }

function DiscoverNewMusic() {
  const coverVisible = useCoverVisible("new")
  const searchParams = useSearchParams()
  const [{ type, area: requestedRegion }, setFilters] = useQueryStates({
    type: parseAsStringLiteral(["0", "1"]).withDefault("0"),
    area: indexParser,
  }, filterHistory)
  const songs = type === "1"
  const region = newRegions[requestedRegion] ? requestedRegion : 0
  const area = newRegions[region]
  const query = new URLSearchParams(searchParams)
  query.set("area", String(region))
  const music = useInfiniteQuery({
    queryKey: ["netease", "discover-new", songs, area.album],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => axios.get<{ albums?: CatalogEntry[]; data?: NeteaseSong[]; total?: number }>(
      songs ? "/top/song" : "/album/new",
      { params: songs ? { type: area.song } : { cat: area.album, limit: perPage, offset: pageParam }, signal, netease: { checkCode: "catalog" } },
    ).then(({ data }) => data),
    getNextPageParam: ({ total, albums }, _pages, offset) => !songs && albums?.length && (total ?? 0) > offset + perPage
      ? offset + perPage : undefined,
  })
  const pages = music.data?.pages ?? []
  const tracks = pages.flatMap((page) => page.data ?? []).map(toNeteaseTrack)
  const albums = pages.flatMap((page) => page.albums ?? [])

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <CatalogNavigation root="/discover/new" tabs={newMusicTabs} active={type} label="新音乐类型" query={query} queryTab={{ name: "type" }} />
        <ToggleGroup aria-label="地区" variant="outline" size="sm" className="max-w-full flex-wrap" value={[String(region)]}
          onValueChange={([next]) => { if (next !== undefined) void setFilters({ type, area: Number(next) }) }}>
          {newRegions.map(({ name }, index) => <ToggleGroupItem key={name} value={String(index)}>{name}</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
      <CatalogState pending={music.isPending} fallback={songs ? <CatalogTracks loading coverScope="new" /> : <CatalogGrid kind="album" loadingCount={6} hideCover={!coverVisible} />} error={music.isError && !pages.length ? music.error : null} empty={!tracks.length && !albums.length} retry={music.refetch}>
        {songs ? <CatalogTracks tracks={tracks} coverScope="new" /> : <CatalogGrid entries={albums} kind="album" hideCover={!coverVisible} />}
        <LoadMore more={music.hasNextPage} busy={music.isFetchingNextPage} failed={music.isFetchNextPageError} load={music.fetchNextPage} />
      </CatalogState>
    </>
  )
}

const mvAreas = ["全部", "内地", "港台", "欧美", "日本", "韩国"] as const
const mvTypes = ["全部", "官方版", "原生", "现场版", "网易出品"] as const
const mvOrders = ["上升最快", "最热", "最新"] as const
const mvPageSize = 30

function DiscoverMvs() {
  const [{ area, type, order }, setFilters] = useQueryStates({
    area: parseAsStringLiteral(mvAreas).withDefault("全部"),
    type: parseAsStringLiteral(mvTypes).withDefault("全部"),
    order: parseAsStringLiteral(mvOrders).withDefault("上升最快"),
  }, filterHistory)
  const videos = useInfiniteQuery({
    queryKey: ["netease", "discover-mvs", area, type, order],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => axios.get<{ data?: CatalogEntry[]; hasMore?: boolean; count?: number }>(
      "/mv/all",
      { params: { area, type, order, offset: pageParam, limit: mvPageSize }, signal, netease: { checkCode: "catalog" } },
    ).then(({ data }) => data),
    getNextPageParam: ({ data, hasMore, count }, _pages, offset) => {
      if (!data?.length) return undefined
      const next = offset + mvPageSize
      const more = hasMore ?? (count === undefined ? data.length === mvPageSize : next < count)
      return more ? next : undefined
    },
  })
  const entries = [...new Map(videos.data?.pages.flatMap((page) =>
    (page.data ?? []).map((entry) => [String(entry.id), entry] as const),
  )).values()]

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Filter label="MV 地区" value={area} options={mvAreas.map((value) => ({ value, label: value }))}
          onChange={(next) => void setFilters({ area: next })} />
        <Filter label="MV 类型" value={type} options={mvTypes.map((value) => ({ value, label: value }))}
          onChange={(next) => void setFilters({ type: next })} />
        <Filter label="MV 排序" value={order} options={mvOrders.map((value) => ({ value, label: value }))}
          onChange={(next) => void setFilters({ order: next })} />
      </div>
      <CatalogState pending={videos.isPending} fallback={<CatalogGrid kind="video" loadingCount={6} />}
        error={videos.data ? null : videos.error} empty={!entries.length} retry={videos.refetch}>
        <CatalogGrid entries={entries} kind="video" />
        <LoadMore more={videos.hasNextPage} busy={videos.isFetchingNextPage} failed={videos.isFetchNextPageError} load={videos.fetchNextPage} />
      </CatalogState>
    </>
  )
}

function DiscoverRecommendations() {
  return <HomeRecommendations sections={["playlist", "radar", "album", "artist", "video", "radio"]} />
}

const views = { recommendations: DiscoverRecommendations, playlists: DiscoverPlaylists, toplists: DiscoverToplists, artists: DiscoverArtists, new: DiscoverNewMusic, mvs: DiscoverMvs }

export function DiscoverPage({ section = "playlists" }: { section?: DiscoverSection }) {
  const View = views[section]

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <PageHeader title={discoverSectionTitles[section]} />
      <View />
    </section>
  )
}
