'use client'

import { PageHeader } from "@/features/shell/page-header"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { Flame } from "lucide-react"
import Link from "next/link"
import { createParser, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  Combobox, ComboboxCollection, ComboboxContent, ComboboxEmpty, ComboboxGroup, ComboboxInput,
  ComboboxItem, ComboboxLabel, ComboboxList, ComboboxSeparator,
} from "@/components/ui/combobox"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCoverVisible } from "@/features/settings/preferences"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { toNeteaseTrack, type NeteaseSong } from "@/lib/netease"

import { CatalogGrid, CatalogState, CatalogNavigation, CatalogTracks, Cover, type CatalogEntry } from "./catalog-content"
import { LoadMore } from "./catalog-pagination"
import { catalogCover, catalogHref } from "./catalog-model"

import { HomeRecommendations } from "./home-page"

import type { DiscoverSection } from "./catalog-routes"

const tabs = { playlists: "歌单", toplists: "排行榜", artists: "歌手", new: "最新音乐", recommendations: "为你推荐" } satisfies Record<DiscoverSection, string>
const perPage = 50

const filterHistory = { history: "push", clearOnDefault: false } as const
const indexParser = createParser({
  parse: (value) => {
    const index = Number(value)
    return Number.isInteger(index) ? index : null
  },
  serialize: String,
}).withDefault(0)

function Filter({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <Combobox items={options} value={options.find((option) => option.value === value) ?? null}
      itemToStringLabel={(item) => item.label} onValueChange={(next) => { if (next) onChange(next.value) }}>
      <ComboboxInput className="w-40 min-w-0 max-w-full" aria-label={label} placeholder={label} />
      <ComboboxContent><ComboboxEmpty>没有匹配的选项</ComboboxEmpty><ComboboxList>
        {(item: { value: string; label: string }) => <ComboboxGroup key={item.value}><ComboboxItem value={item}>{item.label}</ComboboxItem></ComboboxGroup>}
      </ComboboxList></ComboboxContent>
    </Combobox>
  )
}

type PlaylistCategory = { name: string; category?: number; hot?: boolean }
type PlaylistCategoryGroup = { label: string; items: PlaylistCategory[] }
type PlaylistCategories = { categories?: Record<string, string>; sub?: PlaylistCategory[]; tags?: PlaylistCategory[] }

function PlaylistCategoryFilter({ groups, value, onChange }: {
  groups: PlaylistCategoryGroup[]
  value: string
  onChange: (value: string) => void
}) {
  const selected = groups.flatMap(({ items }) => items).find(({ name }) => name === value)
  return (
    <Combobox items={groups} value={selected ?? null} itemToStringLabel={(item) => item.name}
      itemToStringValue={(item) => item.name} onValueChange={(next) => { if (next) onChange(next.name) }}>
      <ComboboxInput className="w-40 min-w-0 max-w-full" aria-label="歌单分类" placeholder="歌单分类" />
      <ComboboxContent>
        <ComboboxEmpty>没有匹配的选项</ComboboxEmpty>
        <ComboboxList>
          {(group: PlaylistCategoryGroup, index: number) => (
            <ComboboxGroup key={group.label} items={group.items}>
              {index > 0 && <ComboboxSeparator />}
              {group.label && <ComboboxLabel>{group.label}</ComboboxLabel>}
              <ComboboxCollection>
                {(item: PlaylistCategory) => (
                  <ComboboxItem value={item} key={item.name}>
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
        <PlaylistCategoryFilter groups={groups} value={category} onChange={(value) => void setFilters({ cat: value, hq })} />
        <Button variant={highQuality ? "default" : "outline"} aria-pressed={highQuality}
          onClick={() => void setFilters({ cat: "全部", hq: highQuality ? "false" : "true" })}>精品歌单</Button>
      </div>
      <CatalogState pending={categories.isPending} error={categories.error} retry={categories.refetch}>{null}</CatalogState>
      <CatalogState pending={lists.isPending} error={lists.isError && !entries.length ? lists.error : null} empty={!entries.length} retry={lists.refetch}>
        <CatalogGrid entries={entries} kind="playlist" hideCover={!coverVisible} />
        <LoadMore more={lists.hasNextPage} busy={lists.isFetchingNextPage} failed={lists.isFetchNextPageError} load={lists.fetchNextPage} />
      </CatalogState>
    </>
  )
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
    <CatalogState pending={top.isPending} error={top.error} empty={!entries.length} retry={top.refetch}>
      {official.length > 0 && (
        <section className="@container flex flex-col gap-3">
          <h2 className="text-xl font-semibold">官方榜</h2>
          <ul className="grid grid-cols-2 gap-3 @xl:grid-cols-3 @4xl:grid-cols-5">
            {official.map((entry) => (
              <li key={entry.id} className="min-w-0">
                <Link href={catalogHref("playlist", entry.id)} className="block h-full">
                  <Card size="sm" className="h-full">
                    <CardHeader className="flex flex-row items-center gap-3">
                      {coverVisible && <Cover url={catalogCover(entry)} className="size-14 rounded-md" />}
                      <div className="min-w-0">
                        <CardTitle><h3 className="truncate">{entry.name}</h3></CardTitle>
                        {entry.updateFrequency && <Badge variant="secondary">{entry.updateFrequency}</Badge>}
                      </div>
                    </CardHeader>
                    {!!entry.tracks?.length && (
                      <CardContent>
                        <ol className="flex min-w-0 list-decimal flex-col gap-1 pl-5 text-sm text-muted-foreground">
                          {entry.tracks.slice(0, 3).map(({ first, second }) => (
                            <li className="min-w-0" key={`${first}-${second}`}>
                              <span className="block truncate">{first} · {second}</span>
                            </li>
                          ))}
                        </ol>
                      </CardContent>
                    )}
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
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
      <CatalogState pending={artists.isPending} error={artists.isError && !entries.length ? artists.error : null} empty={!entries.length} retry={artists.refetch}>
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

function DiscoverNewMusic() {
  const coverVisible = useCoverVisible("new")
  const [{ type, area: requestedRegion }, setFilters] = useQueryStates({
    type: parseAsStringLiteral(["0", "1"]).withDefault("0"),
    area: indexParser,
  }, filterHistory)
  const songs = type === "1"
  const region = newRegions[requestedRegion] ? requestedRegion : 0
  const area = newRegions[region]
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
        <ToggleGroup aria-label="新音乐类型" variant="outline" size="sm" className="max-w-full flex-wrap" value={[type]}
          onValueChange={([next]) => { if (next === "0" || next === "1") void setFilters({ type: next, area: region }) }}>
          <ToggleGroupItem value="0">新碟上架</ToggleGroupItem>
          <ToggleGroupItem value="1">新歌速递</ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup aria-label="地区" variant="outline" size="sm" className="max-w-full flex-wrap" value={[String(region)]}
          onValueChange={([next]) => { if (next !== undefined) void setFilters({ type, area: Number(next) }) }}>
          {newRegions.map(({ name }, index) => <ToggleGroupItem key={name} value={String(index)}>{name}</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
      <CatalogState pending={music.isPending} error={music.isError && !pages.length ? music.error : null} empty={!tracks.length && !albums.length} retry={music.refetch}>
        {songs ? <CatalogTracks tracks={tracks} coverScope="new" /> : <CatalogGrid entries={albums} kind="album" hideCover={!coverVisible} />}
        <LoadMore more={music.hasNextPage} busy={music.isFetchingNextPage} failed={music.isFetchNextPageError} load={music.fetchNextPage} />
      </CatalogState>
    </>
  )
}

function DiscoverRecommendations() {
  return <div className="flex min-w-0 flex-col gap-7">{(["playlist", "radar", "album", "artist", "video", "radio"] as const).map((section) => <HomeRecommendations key={section} section={section} />)}</div>
}

const views = { recommendations: DiscoverRecommendations, playlists: DiscoverPlaylists, toplists: DiscoverToplists, artists: DiscoverArtists, new: DiscoverNewMusic }

export function DiscoverPage({ section = "playlists" }: { section?: keyof typeof views }) {
  const View = views[section]

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-3">
        <PageHeader title="发现音乐" />
        <CatalogNavigation root="/discover" tabs={tabs} />
      </div>
      <View />
    </section>
  )
}
