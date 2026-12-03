'use client'

import { PageHeader } from "@/features/shell/page-header"
import { parseAsString, useQueryState, useQueryStates } from "nuqs"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, AudioLines, ListPlus, Play, RefreshCw } from "lucide-react"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { CatalogGrid, CatalogState } from "@/features/catalog/catalog-content"
import { ResourceActions } from "@/features/catalog/resource-actions"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useCoverVisible } from "@/features/settings/preferences"
import { useLibraryCollection } from "@/features/library/library-queries"
import { Spinner } from "@/components/ui/spinner"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useLibrary } from "@/features/library/library-context"
import { LibraryResourceAction } from "@/features/library/library-controls"
import { usePlayer } from "@/features/player/player-context"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { secureMediaUrl } from "@/lib/netease"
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
  return <Link className={buttonVariants({ variant: "outline", size: "sm", className: "h-auto max-w-full whitespace-normal [overflow-wrap:anywhere]" })} href={`/radio-type?${query}`}>{category.name}</Link>
}

function stationSection(title: string, stations: Station[] | undefined, loading: boolean, error: Error | null, retry: () => void) {
  return (
    <section className="grid min-w-0 grid-cols-1 gap-4">
      <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">{title}</h2>
      <MediaStatus pending={loading} error={error} retry={retry} empty={!stations?.length ? "暂无播客" : undefined} />
      {!!stations?.length && <CatalogGrid kind="radio" entries={stations} />}
    </section>
  )
}

function RadioSubscriptions() {
  const { profile, canManageLibrary, isRestoring, openLogin } = useLibrary()
  const subscriptions = useLibraryCollection("radios")
  if (isRestoring) return <MediaStatus pending />
  if (!canManageLibrary) return <Empty><EmptyHeader><EmptyTitle>{profile ? "订阅需要完整登录" : "登录后查看订阅"}</EmptyTitle><EmptyDescription>登录网易云账号，同步你订阅的播客。</EmptyDescription></EmptyHeader><EmptyContent><Button onClick={() => openLogin()}>登录账号</Button></EmptyContent></Empty>
  return <section className="flex flex-col gap-4" aria-label="我的订阅">
    <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-semibold">我的订阅</h2><Link href="/like/radios" className={buttonVariants({ variant: "ghost", size: "sm" })}>管理订阅</Link></div>
    <CatalogState pending={subscriptions.isPending} error={subscriptions.error} empty={!subscriptions.data?.length} retry={subscriptions.refetch}>
      <CatalogGrid kind="radio" entries={(subscriptions.data ?? []).map((station) => ({ ...station, cover: station.image, artistName: station.detail }))} />
    </CatalogState>
  </section>
}

export function RadioHotPage() {
  const [tab, setTab] = useQueryState("tab", parseAsString.withDefault("recommended").withOptions({ history: "push" }))
  const activeTab = ["recommended", "categories", "subscriptions"].includes(tab) ? tab : "recommended"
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
  const categoryList = (
    <Card>
      <CardHeader><CardTitle><h2>全部分类</h2></CardTitle></CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <MediaStatus pending={categories.isPending} error={categories.error} retry={() => { void categories.refetch() }} empty={!categories.data?.categories?.length ? "暂无播客分类" : undefined} />
        {categories.data?.categories?.map((category) => <CategoryLink key={category.id} category={category} />)}
      </CardContent>
    </Card>
  )
  return (
    <div className="grid min-w-0 grid-cols-1 gap-7">
      <PageHeader title="播客" />
      <Tabs value={activeTab} onValueChange={(value) => { void setTab(String(value)) }}>
        <TabsList variant="line" aria-label="播客内容"><TabsTrigger value="recommended">推荐</TabsTrigger><TabsTrigger value="categories">分类</TabsTrigger><TabsTrigger value="subscriptions">我的订阅</TabsTrigger></TabsList>
        <TabsContent value="recommended" className="flex min-w-0 flex-col gap-6">
          {categoryList}
          {stationSection("热门推荐", top.data?.toplist, top.isPending, top.error, () => { void top.refetch() })}
          <MediaStatus pending={recommended.isPending} error={recommended.error} retry={() => { void recommended.refetch() }} empty={!recommended.data?.data?.some((category) => category.radios?.length) ? "暂无分类推荐" : undefined} />
          {recommended.data?.data?.filter((category) => category.radios?.length).map((category) => (
            <section key={category.categoryId} className="grid min-w-0 grid-cols-1 gap-4">
              <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">
                <Link className="hover:underline" href={`/radio-type?${new URLSearchParams({ id: String(category.categoryId), name: category.categoryName })}`}>{category.categoryName}</Link>
              </h2>
              <CatalogGrid kind="radio" entries={category.radios ?? []} />
            </section>
          ))}
        </TabsContent>
        <TabsContent value="categories">{categoryList}</TabsContent>
        <TabsContent value="subscriptions"><RadioSubscriptions /></TabsContent>
      </Tabs>
    </div>
  )
}

export function RadioTypePage() {
  const [{ id, name }] = useQueryStates({ id: parseAsString.withDefault(""), name: parseAsString })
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
  if (!id || !name) redirect("/403")
  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <Link className={buttonVariants({ variant: "ghost", className: "w-fit" })} href="/radio-hot"><ArrowLeft data-icon="inline-start" />全部分类</Link>
      <PageHeader title={name} />
      <Tabs className="min-w-0" defaultValue="hot">
          <TabsList variant="line" aria-label="播客内容">
            <TabsTrigger value="hot">热门</TabsTrigger>
            <TabsTrigger value="recommended">推荐</TabsTrigger>
          </TabsList>
          <TabsContent className="grid min-w-0 grid-cols-1 gap-4 pt-4" value="hot">
            <MediaStatus pending={hot.isPending} error={hot.error} retry={() => { void (hot.isFetchNextPageError ? hot.fetchNextPage() : hot.refetch()) }} empty={!stations?.length ? "暂无热门播客" : undefined} />
            {!!stations?.length && <CatalogGrid kind="radio" entries={stations} />}
            {hot.isFetchingNextPage && <p role="status">正在加载更多播客</p>}
            {hot.hasNextPage && !hot.isFetchNextPageError && <Button className="justify-self-start" variant="outline" disabled={hot.isFetching} onClick={() => { void hot.fetchNextPage() }}>加载更多</Button>}
          </TabsContent>
          <TabsContent className="min-w-0 pt-4" value="recommended">
            <MediaStatus pending={recommended.isPending} error={recommended.error} retry={() => { void recommended.refetch() }} empty={!recommended.data?.djRadios?.length ? "暂无推荐播客" : undefined} />
            {!!recommended.data?.djRadios?.length && <CatalogGrid kind="radio" entries={recommended.data.djRadios} />}
          </TabsContent>
      </Tabs>
    </div>
  )
}

interface ProgramResponse {
  programs?: RadioProgram[]
  more?: boolean
  count?: number
}

function RadioDetail({ id }: { id: string }) {
  const player = usePlayer()
  const { profile, mode } = useLibrary()
  const cache = useQueryClient()
  const coverVisible = useCoverVisible("radio")
  const [search, setSearch] = useState("")
  const detailKey = ["radio-detail", id, profile?.id, mode]
  const programsKey = ["radio-programs", id]
  const detail = useQuery({
    queryKey: detailKey,
    queryFn: async ({ signal }) => {
      const { data } = await axios.get<{ data?: Station; djRadio?: Station; subed?: boolean }>("/dj/detail", { params: { rid: id }, signal })
      if (!(data.data ?? data.djRadio)?.id) throw new Error("未找到播客详情")
      return data
    },
  })
  const station = detail.data?.data ?? detail.data?.djRadio
  const programs = useInfiniteQuery({
    queryKey: programsKey,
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

  async function refresh(resetCache: boolean) {
    playRequest.current?.abort()
    playingAll.reset()
    setSearch("")
    await Promise.all([detailKey, programsKey].map(async (queryKey) => {
      await cache.cancelQueries({ queryKey, exact: true })
      if (resetCache) await cache.resetQueries({ queryKey, exact: true })
      else await cache.refetchQueries({ queryKey, exact: true })
    }))
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      <Link className={buttonVariants({ variant: "ghost", className: "w-fit" })} href="/radio-hot"><ArrowLeft data-icon="inline-start" />播客</Link>
      {!station && <PageHeader title="播客详情" />}
      <MediaStatus pending={detail.isPending} error={detail.error} retry={() => { void detail.refetch() }} />
      {station && (
        <Card>
          <CardHeader className="flex items-start gap-2 sm:gap-4">
            {coverVisible && (station.picUrl || station.coverUrl) && <img width={128} height={128} className="aspect-square h-auto w-20 shrink-0 rounded-md object-cover sm:w-32" src={secureMediaUrl(station.picUrl || station.coverUrl)} alt="" />}
            <div className="grid min-w-0 grid-cols-1 flex-1 content-start gap-1">
              <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">{station.name}</h1>
              <CardDescription className="[overflow-wrap:anywhere]">{[station.dj?.nickname, station.category, station.subCount !== undefined ? `${count.format(station.subCount)} 人订阅` : undefined, station.programCount !== undefined ? `${station.programCount} 期节目` : undefined].filter(Boolean).join(" · ")}</CardDescription>
            </div>
            <CardAction>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" size="icon-sm" aria-label="刷新" title="刷新播客" disabled={detail.isFetching || programs.isFetching} />}>
                  {detail.isFetching || programs.isFetching ? <Spinner /> : <RefreshCw />}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => { void refresh(false) }}>刷新播客</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => { void refresh(true) }}>刷新缓存</DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </CardAction>
          </CardHeader>
          {(station.desc || playingAll.error) && <CardContent className="grid min-w-0 grid-cols-1 gap-3">
            {station.desc && <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{station.desc}</p>}
            <MediaStatus error={playingAll.error} retry={() => playingAll.mutate()} />
          </CardContent>}
          <CardFooter className="flex-wrap gap-2">
            <Button disabled={!episodes.length || playingAll.isPending} onClick={() => playingAll.mutate()}>
              {playingAll.isPending ? <Spinner data-icon="inline-start" /> : <Play data-icon="inline-start" />}
              {playingAll.isPending ? "正在加载节目" : "播放全部"}
            </Button>
            <LibraryResourceAction kind="radios" id={station.id} subscribed={station.subed ?? detail.data?.subed} />
            <ResourceActions kind="radio" id={id} name={station.name} inline />
          </CardFooter>
        </Card>
      )}
      <Tabs className="min-w-0" defaultValue="episodes">
        <TabsList variant="line" aria-label="播客内容">
          <TabsTrigger value="episodes">节目</TabsTrigger>
          <TabsTrigger value="comments">评论</TabsTrigger>
        </TabsList>
        <TabsContent className="grid min-w-0 grid-cols-1 gap-4 pt-4" value="episodes">
          <FieldGroup className="max-w-xs">
            <Field>
              <FieldLabel htmlFor="radio-episode-search" className="sr-only">搜索节目</FieldLabel>
              <Input id="radio-episode-search" type="search" placeholder="搜索已加载节目" value={search} onChange={(event) => setSearch(event.target.value)} />
            </Field>
          </FieldGroup>
          <MediaStatus pending={programs.isPending} error={programs.error} retry={() => { void (programs.isFetchNextPageError ? programs.fetchNextPage() : programs.refetch()) }} empty={!displayed.length ? (trimmed ? "没有匹配的节目" : "暂无节目") : undefined} />
          <ItemGroup role="list" aria-label="节目列表" className="min-w-0 gap-2">
            {displayed.map((episode, index) => {
              const track = queue[index]
              return (
                <Item key={episode.id} role="listitem" variant="outline" size="sm" className="min-w-0">
                  <Button variant="ghost" size="icon-sm" aria-label={`播放 ${episode.name}`} onClick={() => player.play(track, queue)}>{player.current?.commentId === track.commentId ? <AudioLines /> : <Play />}</Button>
                  {coverVisible && track.cover && <ItemMedia variant="image" className="hidden sm:flex"><img width={32} height={32} decoding="async" src={track.cover} alt="" loading="lazy" /></ItemMedia>}
                  <ItemContent className="min-w-0">
                    <ItemTitle className="block w-full max-w-full truncate">{episode.name}</ItemTitle>
                    <ItemDescription>{[episode.createTime !== undefined ? new Date(episode.createTime).toLocaleDateString("zh-CN") : undefined, episode.listenerCount !== undefined ? `${count.format(episode.listenerCount)} 次播放` : undefined].filter(Boolean).join(" · ")}</ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    {track.duration !== undefined && <span className="text-xs text-muted-foreground">{Math.floor(track.duration / 60)}:{String(Math.floor(track.duration % 60)).padStart(2, "0")}</span>}
                    <Button variant="ghost" size="icon-sm" aria-label={`将 ${episode.name} 加入播放队列`} onClick={() => player.enqueue(track)}><ListPlus /></Button>
                    <Link className={buttonVariants({ variant: "ghost", size: "sm" })} href={`/comment?id=${episode.id}&type=4`}>评论</Link>
                  </ItemActions>
                </Item>
              )
            })}
          </ItemGroup>
          {programs.isFetchingNextPage && <p role="status">正在加载更多节目</p>}
          {programs.hasNextPage && !programs.isFetchNextPageError && <Button className="justify-self-start" variant="outline" disabled={programs.isFetching} onClick={() => { void programs.fetchNextPage() }}>加载更多节目</Button>}
        </TabsContent>
        <TabsContent className="min-w-0 pt-4" value="comments"><CommentPanel id={id} type={7} /></TabsContent>
      </Tabs>
    </div>
  )
}

export function RadioPage() {
  const [id] = useQueryState("id", parseAsString)
  return id ? <RadioDetail key={id} id={id} /> : redirect("/403")
}
