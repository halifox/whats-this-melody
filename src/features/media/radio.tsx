'use client'

import { pageTitles } from "@/lib/page-titles"
import { PageHeader } from "@/features/shell/page-header"
import { CatalogNavigation } from "@/features/shell/catalog-navigation"
import { parseAsString, parseAsStringLiteral, useQueryState, useQueryStates } from "nuqs"
import { useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { redirect, useSearchParams } from "next/navigation"
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query"
import { ArrowLeft, AudioLines, ListPlus, Play } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { CatalogGrid, Cover } from "@/features/catalog/catalog-content"
import { ResourceActions } from "@/features/catalog/resource-actions"
import { useCoverVisible } from "@/features/settings/preferences"
import { Skeleton } from "@/components/ui/skeleton"
import { SkeletonLine } from "@/components/ui/skeleton-line"
import { Spinner } from "@/components/ui/spinner"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useLibrary } from "@/features/library/library-context"
import { LibraryResourceAction } from "@/features/library/library-controls"
import { usePlayer } from "@/features/player/player-context"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { secureMediaUrl } from "@/features/netease/tracks"
import { CommentPanel } from "./comments"
import { episodeTrack, type RadioProgram } from "./media-model"
import { MediaStatus } from "./media-status"

interface Station {
  id: number
  name: string
  picUrl?: string
  coverUrl?: string
  desc?: string
  category?: string
  programCount?: number
  subCount?: number
  subed?: boolean
  dj?: { nickname?: string }
}

const count = new Intl.NumberFormat("zh-CN", { notation: "compact" })

function CategoryLink({ category }: { category: { id: number; name: string } }) {
  const query = new URLSearchParams({ id: String(category.id), name: category.name })
  return <Link className={buttonVariants({ variant: "outline", size: "sm", className: "h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]" })} href={`/wyy/radio-type?${query}`}>{category.name}</Link>
}

function stationSection(title: string, stations: Station[] | undefined, loading: boolean, error: Error | null, retry: () => void) {
  return (
    <section className="grid min-w-0 grid-cols-1 gap-4">
      <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">{title}</h2>
      <MediaStatus pending={loading} fallback={<CatalogGrid kind="radio" loadingCount={6} />} error={error} retry={retry} empty={!stations?.length ? "暂无播客" : undefined} />
      {!!stations?.length && <CatalogGrid kind="radio" entries={stations} />}
    </section>
  )
}

export function RadioHotPage() {
  const categories = useQuery({
    queryKey: ["radio-categories"],
    queryFn: ({ signal }) => axios.get<{ categories?: { id: number; name: string }[] }>("/dj/catelist", { signal }).then(({ data }) => data),
  })
  const top = useQuery({
    queryKey: ["radio-top", "hot"],
    queryFn: ({ signal }) => axios.get<{ toplist?: Station[] }>("/dj/toplist", { params: { type: "hot", limit: 20 }, signal }).then(({ data }) => data),
  })
  const recommended = useQuery({
    queryKey: ["radio-category-recommendations"],
    queryFn: ({ signal }) => axios.get<{ data?: { categoryId: number; categoryName: string; radios?: Station[] }[] }>(
      "/dj/category/recommend",
      { signal },
    ).then(({ data }) => data),
  })
  const categoriesReady = !categories.isPending || categories.isFetched
  const topReady = !top.isPending || top.isFetched
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title={pageTitles.radio} />
      <Card>
        <CardHeader><CardTitle><h2>全部分类</h2></CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <MediaStatus pending={categories.isPending} fallback={<div className="contents" role="status" aria-label="正在加载播客分类">
            {Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-7 w-16" />)}
          </div>} error={categories.error} retry={() => { void categories.refetch() }} empty={!categories.data?.categories?.length ? "暂无播客分类" : undefined} />
          {categories.data?.categories?.map((category) => <CategoryLink key={category.id} category={category} />)}
        </CardContent>
      </Card>
      {categoriesReady && stationSection("热门推荐", top.data?.toplist, top.isPending, top.error, () => { void top.refetch() })}
      {categoriesReady && topReady && <>
        <MediaStatus pending={recommended.isPending} fallback={<section className="grid min-w-0 grid-cols-1 gap-4">
          <div className="text-xl font-semibold"><SkeletonLine className="w-28" /></div>
          <CatalogGrid kind="radio" loadingCount={6} />
        </section>} error={recommended.error} retry={() => { void recommended.refetch() }} empty={!recommended.data?.data?.some((category) => category.radios?.length) ? "暂无分类推荐" : undefined} />
        {recommended.data?.data?.filter((category) => category.radios?.length).map((category) => (
          <section key={category.categoryId} className="grid min-w-0 grid-cols-1 gap-4">
            <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">
              <Link className="hover:underline" href={`/wyy/radio-type?${new URLSearchParams({ id: String(category.categoryId), name: category.categoryName })}`}>{category.categoryName}</Link>
            </h2>
            <CatalogGrid kind="radio" entries={category.radios ?? []} />
          </section>
        ))}
      </>}
    </div>
  )
}

const radioTypeTabs = { hot: "热门", recommended: "推荐" }

export function RadioTypePage() {
  const query = useSearchParams()
  const [{ id, name, tab }] = useQueryStates({
    id: parseAsString.withDefault(""), name: parseAsString,
    tab: parseAsStringLiteral(["hot", "recommended"]).withDefault("hot"),
  })
  const hot = useInfiniteQuery({
    queryKey: ["radio-category", id, "hot"],
    enabled: !!id,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => axios.get<{ djRadios?: Station[]; hasMore?: boolean; more?: boolean }>(
      "/dj/radio/hot",
      { params: { cateId: id, limit: 50, offset: pageParam }, signal },
    ).then(({ data }) => data),
    getNextPageParam: (last, _pages, offset) => (last.hasMore ?? last.more) && last.djRadios?.length ? offset + last.djRadios.length : undefined,
  })
  const recommended = useQuery({
    queryKey: ["radio-category", id, "recommended"],
    enabled: !!id,
    queryFn: ({ signal }) => axios.get<{ djRadios?: Station[] }>("/dj/recommend/type", { params: { type: id }, signal }).then(({ data }) => data),
  })
  const stations = hot.data?.pages.flatMap((page) => page.djRadios ?? [])
  if (!id || !name) redirect("/wyy/403")
  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <Link className={buttonVariants({ variant: "ghost", className: "w-fit" })} href="/wyy/radio-hot"><ArrowLeft data-icon="inline-start" />全部分类</Link>
      <div className="flex min-w-0 flex-col gap-3">
        <PageHeader title={name} />
        <CatalogNavigation root="/radio-type" tabs={radioTypeTabs} active={tab} label="播客内容" query={query}
          queryTab={{ name: "tab", defaultValue: "hot" }} />
      </div>
      {tab === "hot" ? (
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <MediaStatus pending={hot.isPending} fallback={<CatalogGrid kind="radio" loadingCount={6} />} error={hot.error} retry={() => { void (hot.isFetchNextPageError ? hot.fetchNextPage() : hot.refetch()) }} empty={!stations?.length ? "暂无热门播客" : undefined} />
          {!!stations?.length && <CatalogGrid kind="radio" entries={stations} />}
          {hot.isFetchingNextPage && <p role="status">正在加载更多播客</p>}
          {hot.hasNextPage && !hot.isFetchNextPageError && <Button className="justify-self-start" variant="outline" disabled={hot.isFetching} onClick={() => { void hot.fetchNextPage() }}>加载更多</Button>}
        </div>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <MediaStatus pending={recommended.isPending} fallback={<CatalogGrid kind="radio" loadingCount={6} />} error={recommended.error} retry={() => { void recommended.refetch() }} empty={!recommended.data?.djRadios?.length ? "暂无推荐播客" : undefined} />
          {!!recommended.data?.djRadios?.length && <CatalogGrid kind="radio" entries={recommended.data.djRadios} />}
        </div>
      )}
    </div>
  )
}

function EpisodeRow({ play, cover, title, metadata, actions }: {
  play: ReactNode; cover?: ReactNode; title: ReactNode; metadata: ReactNode; actions: ReactNode
}) {
  return <Item role="listitem" variant="outline" size="sm" className="min-w-0">
    {play}
    {cover && <ItemMedia variant="image" className="hidden sm:flex">{cover}</ItemMedia>}
    <ItemContent className="min-w-0">
      <ItemTitle className="block w-full max-w-full truncate">{title}</ItemTitle>
      <ItemDescription className="min-h-5">{metadata}</ItemDescription>
    </ItemContent>
    <ItemActions>{actions}</ItemActions>
  </Item>
}

interface ProgramResponse {
  programs?: RadioProgram[]
  more?: boolean
  count?: number
}

const radioDetailTabs = { episodes: "节目", comments: "评论" }

function RadioDetail({ id }: { id: string }) {
  const query = useSearchParams()
  const [tab] = useQueryState("tab", parseAsStringLiteral(["episodes", "comments"]).withDefault("episodes"))
  const player = usePlayer()
  const { profile, mode } = useLibrary()
  const coverVisible = useCoverVisible("radio")
  const [search, setSearch] = useState("")
  const detail = useQuery({
    queryKey: ["radio-detail", id, profile?.id, mode],
    queryFn: async ({ signal }) => {
      const { data } = await axios.get<{ data?: Station; djRadio?: Station; subed?: boolean }>("/dj/detail", { params: { rid: id }, signal })
      if (!(data.data ?? data.djRadio)?.id) throw new Error("未找到播客详情")
      return data
    },
  })
  const station = detail.data?.data ?? detail.data?.djRadio
  const detailReady = !detail.isPending || detail.isFetched
  const programs = useInfiniteQuery({
    queryKey: ["radio-programs", id],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => axios.get<ProgramResponse>("/dj/program", { params: { rid: id, limit: 50, offset: pageParam }, signal }).then(({ data }) => data),
    getNextPageParam: (last, _pages, offset) => {
      const size = last.programs?.length || 0
      if (size && (last.more ?? offset + size < (last.count ?? station?.programCount ?? 0))) return offset + size
    },
  })
  const playRequest = useRef<AbortController>(null)
  useEffect(() => () => playRequest.current?.abort(), [])
  const episodes = programs.data?.pages.flatMap((page) => page.programs ?? []) ?? []
  const trimmed = search.trim().toLocaleLowerCase()
  const displayed = episodes.filter((episode) => !trimmed || episode.name.toLocaleLowerCase().includes(trimmed))
  const queue = displayed.map(episodeTrack)
  const playingAll = useMutation({
    mutationFn: async () => {
      const controller = new AbortController()
      playRequest.current?.abort()
      playRequest.current = controller
      const all = [...episodes]
      let offset = all.length
      let more = programs.hasNextPage
      while (more && !controller.signal.aborted) {
        const { data: page } = await axios.get<ProgramResponse>(
          "/dj/program",
          { params: { rid: id, limit: 50, offset }, signal: controller.signal },
        )
        const batch = page.programs ?? []
        all.push(...batch)
        offset += batch.length
        more = !!batch.length && (page.more ?? offset < (page.count ?? station?.programCount ?? 0))
      }
      if (controller.signal.aborted) return
      const tracks = [...new Map(all.map((episode) => [episode.id, episodeTrack(episode)])).values()]
      if (tracks[0]) await player.play(tracks[0], tracks)
    },
  })

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      <Link className={buttonVariants({ variant: "ghost", className: "w-fit" })} href="/wyy/radio-hot"><ArrowLeft data-icon="inline-start" />播客</Link>
      {!station && !detail.isPending && <PageHeader title="播客详情" />}
      <MediaStatus error={detail.error} retry={() => { void detail.refetch() }} />
      {(station || detail.isPending) && (
        <Card aria-busy={detail.isPending}>
          <CardHeader className="flex items-start gap-2 sm:gap-4">
            {coverVisible && (detail.isPending
              ? <Skeleton className="size-20 shrink-0 sm:size-32" />
              : <Cover className="size-20 sm:size-32" url={secureMediaUrl(station?.picUrl || station?.coverUrl)} />)}
            <div className="grid min-w-0 grid-cols-1 flex-1 content-start gap-1">
              <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">{station?.name ?? <SkeletonLine className="w-40 max-w-full" />}</h1>
              <CardDescription className="[overflow-wrap:anywhere]">{station ? [station.dj?.nickname, station.category, station.subCount !== undefined ? `${count.format(station.subCount)} 人订阅` : undefined, station.programCount !== undefined ? `${station.programCount} 期节目` : undefined].filter(Boolean).join(" · ") : <SkeletonLine className="w-32 max-w-full" />}</CardDescription>
            </div>
          </CardHeader>
          {(detail.isPending || station?.desc || playingAll.error) && <CardContent className="grid min-w-0 grid-cols-1 gap-3">
            {detail.isPending && <div className="text-sm"><SkeletonLine className="w-4/5" /></div>}
            {station?.desc && <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{station.desc}</p>}
            <MediaStatus error={playingAll.error} retry={() => playingAll.mutate()} />
          </CardContent>}
          <CardFooter className="flex-wrap gap-2">
            <Button disabled={!episodes.length || playingAll.isPending} onClick={() => playingAll.mutate()}>
              {playingAll.isPending ? <Spinner data-icon="inline-start" /> : <Play data-icon="inline-start" />}
              {playingAll.isPending ? "正在加载节目" : "播放全部"}
            </Button>
            {station ? <>
              <LibraryResourceAction kind="radios" id={station.id} subscribed={station.subed ?? detail.data?.subed} />
              <ResourceActions kind="radio" id={id} name={station.name} />
            </> : <><Skeleton className="h-8 w-20" /><Skeleton className="h-8 w-20" /></>}
          </CardFooter>
        </Card>
      )}
      {(detailReady || detail.isPending) && <CatalogNavigation root="/radio" tabs={radioDetailTabs} active={tab} label="播客内容" query={query}
        queryTab={{ name: "tab", defaultValue: "episodes" }} />}
      {(detailReady || detail.isPending) && (tab === "episodes" ? (
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <FieldGroup className="max-w-xs">
            <Field>
              <FieldLabel htmlFor="radio-episode-search" className="sr-only">搜索节目</FieldLabel>
              <Input id="radio-episode-search" type="search" placeholder="搜索已加载节目" value={search} onChange={(event) => setSearch(event.target.value)} />
            </Field>
          </FieldGroup>
          <MediaStatus pending={programs.isPending} fallback={<>
            <span role="status" className="sr-only">正在加载节目</span>
            <ItemGroup aria-hidden="true" className="min-w-0 gap-2">
              {[0, 1, 2, 3].map((index) => <EpisodeRow key={index}
                play={<Skeleton className="size-7" />}
                cover={coverVisible && <Skeleton className="size-8" />}
                title={<SkeletonLine className="w-3/5" />}
                metadata={<SkeletonLine className="w-2/5" />}
                actions={<Skeleton className="h-7 w-28" />}
              />)}
            </ItemGroup>
          </>} error={programs.error} retry={() => { void (programs.isFetchNextPageError ? programs.fetchNextPage() : programs.refetch()) }} empty={!displayed.length ? (trimmed ? "没有匹配的节目" : "暂无节目") : undefined} />
          {displayed.length > 0 && <ItemGroup role="list" aria-label="节目列表" className="min-w-0 gap-2">
            {displayed.map((episode, index) => {
              const track = queue[index]
              return (
                <EpisodeRow key={episode.id}
                  play={<Button variant="ghost" size="icon-sm" aria-label={`播放 ${episode.name}`} onClick={() => player.play(track, queue)}>{player.current?.commentId === track.commentId ? <AudioLines /> : <Play />}</Button>}
                  cover={coverVisible && <Cover url={track.cover} className="size-8" />}
                  title={episode.name}
                  metadata={[episode.createTime !== undefined ? new Date(episode.createTime).toLocaleDateString("zh-CN") : undefined, episode.listenerCount !== undefined ? `${count.format(episode.listenerCount)} 次播放` : undefined].filter(Boolean).join(" · ")}
                  actions={<>
                    {track.duration !== undefined && <span className="text-xs text-muted-foreground">{Math.floor(track.duration / 60)}:{String(Math.floor(track.duration % 60)).padStart(2, "0")}</span>}
                    <Button variant="ghost" size="icon-sm" aria-label={`将 ${episode.name} 加入播放队列`} onClick={() => player.enqueue(track)}><ListPlus /></Button>
                    <Link className={buttonVariants({ variant: "ghost", size: "sm" })} href={`/wyy/comment?id=${episode.id}&type=4`}>评论</Link>
                  </>}
                />
              )
            })}
          </ItemGroup>}
          {programs.isFetchingNextPage && <p role="status">正在加载更多节目</p>}
          {programs.hasNextPage && !programs.isFetchNextPageError && <Button className="justify-self-start" variant="outline" disabled={programs.isFetching} onClick={() => { void programs.fetchNextPage() }}>加载更多节目</Button>}
        </div>
      ) : <CommentPanel id={id} type={7} />)}
    </div>
  )
}

export function RadioPage() {
  const [id] = useQueryState("id", parseAsString)
  return id ? <RadioDetail key={id} id={id} /> : redirect("/wyy/403")
}
