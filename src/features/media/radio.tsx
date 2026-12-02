'use client'

import { parseAsString, useQueryState, useQueryStates } from "nuqs"
import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query"
import { ArrowLeft, AudioLines, CirclePlay, ListPlus, Play, RadioTower } from "lucide-react"
import { Button } from "@/components/ui/button"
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
  return <Link className="rounded-md border px-3 py-2 text-sm transition-colors hover:bg-muted" href={`/radio-type?${query}`}>{category.name}</Link>
}

function RadioGrid({ stations }: { stations: Station[] }) {
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {stations.map((item) => (
        <li key={item.id} className="min-w-0">
          <Link className="group grid gap-2 rounded-lg focus-visible:outline-ring" href={`/radio?id=${item.id}`}>
            <div className="relative grid aspect-square place-items-center overflow-hidden rounded-lg bg-muted">
              {item.picUrl || item.coverUrl
                ? <img className="size-full object-cover transition-transform group-hover:scale-105" loading="lazy" src={secureMediaUrl(item.picUrl || item.coverUrl)} alt="" />
                : <RadioTower className="size-8 text-muted-foreground" />}
              <CirclePlay className="absolute right-3 bottom-3 size-8 text-white opacity-0 drop-shadow group-hover:opacity-100 group-focus-visible:opacity-100" />
            </div>
            <span className="truncate text-sm font-medium">{item.name}</span>
            {(item.dj?.nickname || item.desc) && <span className="truncate text-xs text-muted-foreground">{item.dj?.nickname || item.desc}</span>}
          </Link>
        </li>
      ))}
    </ul>
  )
}

function stationSection(title: string, stations: Station[] | undefined, loading: boolean, error: Error | null, retry: () => void) {
  return (
    <section className="grid gap-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      <MediaStatus pending={loading} error={error} retry={retry} empty={!stations?.length ? "暂无播客" : undefined} />
      {!!stations?.length && <RadioGrid stations={stations} />}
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
  return (
    <div className="grid gap-7">
      <h1 className="text-3xl font-semibold">播客</h1>
      <section className="grid gap-3">
        <h2 className="text-xl font-semibold">全部分类</h2>
        <MediaStatus pending={categories.isPending} error={categories.error} retry={() => { void categories.refetch() }} />
        <div className="flex flex-wrap gap-2">{categories.data?.categories?.map((category) => <CategoryLink key={category.id} category={category} />)}</div>
      </section>
      {stationSection("热门推荐", top.data?.toplist, top.isPending, top.error, () => { void top.refetch() })}
      <MediaStatus pending={recommended.isPending} error={recommended.error} retry={() => { void recommended.refetch() }} />
      {recommended.data?.data?.filter((category) => category.radios?.length).map((category) => (
        <section key={category.categoryId} className="grid gap-4">
          <h2 className="text-xl font-semibold">
            <Link className="hover:underline" href={`/radio-type?${new URLSearchParams({ id: String(category.categoryId), name: category.categoryName })}`}>{category.categoryName}</Link>
          </h2>
          <RadioGrid stations={category.radios ?? []} />
        </section>
      ))}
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
    <div className="grid gap-5">
      <Link className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground" href="/radio-hot"><ArrowLeft className="size-4" />全部分类</Link>
      <h1 className="text-3xl font-semibold">{name}</h1>
      <Tabs defaultValue="hot">
          <TabsList>
            <TabsTrigger value="hot">热门</TabsTrigger>
            <TabsTrigger value="recommended">推荐</TabsTrigger>
          </TabsList>
          <TabsContent className="grid gap-4 pt-4" value="hot">
            <MediaStatus pending={hot.isPending} error={hot.error} retry={() => { void (hot.isFetchNextPageError ? hot.fetchNextPage() : hot.refetch()) }} empty={!stations?.length ? "暂无热门播客" : undefined} />
            {!!stations?.length && <RadioGrid stations={stations} />}
            {hot.hasNextPage && !hot.isFetchNextPageError && <Button className="justify-self-start" variant="outline" disabled={hot.isFetching} onClick={() => { void hot.fetchNextPage() }}>加载更多</Button>}
          </TabsContent>
          <TabsContent className="pt-4" value="recommended">
            <MediaStatus pending={recommended.isPending} error={recommended.error} retry={() => { void recommended.refetch() }} empty={!recommended.data?.djRadios?.length ? "暂无推荐播客" : undefined} />
            {!!recommended.data?.djRadios?.length && <RadioGrid stations={recommended.data.djRadios} />}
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
  const [search, setSearch] = useState("")
  const detail = useQuery({
    queryKey: ["radio-detail", id, profile?.id, mode],
    queryFn: ({ signal }) => axios.get<{ data?: Station; djRadio?: Station; subed?: boolean }>("/dj/detail", { params: { rid: id }, signal }).then(({ data }) => data),
  })
  const station = detail.data?.data ?? detail.data?.djRadio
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
    <div className="grid gap-6">
      <Link className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground" href="/radio-hot"><ArrowLeft className="size-4" />播客</Link>
      <MediaStatus pending={detail.isPending} error={detail.error} retry={() => { void detail.refetch() }} />
      {station && (
        <header className="flex flex-wrap gap-5">
          {station.picUrl && <img className="size-32 rounded-xl object-cover sm:size-44" src={secureMediaUrl(station.picUrl)} alt="" />}
          <div className="grid min-w-0 flex-1 content-start gap-2">
            <h1 className="text-3xl font-semibold break-words">{station.name}</h1>
            <p className="text-sm text-muted-foreground">{[station.dj?.nickname, station.category, station.subCount !== undefined ? `${count.format(station.subCount)} 人订阅` : undefined, station.programCount !== undefined ? `${station.programCount} 期节目` : undefined].filter(Boolean).join(" · ")}</p>
            {station.desc && <p className="text-sm whitespace-pre-wrap">{station.desc}</p>}
            <div className="flex flex-wrap gap-2 pt-2">
              <Button disabled={!episodes.length || playingAll.isPending} onClick={() => playingAll.mutate()}><Play />{playingAll.isPending ? "正在加载节目" : "播放全部"}</Button>
              <LibraryResourceAction kind="radios" id={station.id} subscribed={station.subed ?? detail.data?.subed} />
            </div>
            <MediaStatus error={playingAll.error} retry={() => playingAll.mutate()} />
          </div>
        </header>
      )}
      <Tabs defaultValue="episodes">
        <TabsList>
          <TabsTrigger value="episodes">节目</TabsTrigger><TabsTrigger value="comments">评论</TabsTrigger>
        </TabsList>
        <TabsContent className="grid gap-4 pt-4" value="episodes">
          <Input className="max-w-xs" type="search" aria-label="搜索节目" placeholder="搜索已加载节目" value={search} onChange={(event) => setSearch(event.target.value)} />
          <MediaStatus pending={programs.isPending} error={programs.error} retry={() => { void (programs.isFetchNextPageError ? programs.fetchNextPage() : programs.refetch()) }} empty={!displayed.length ? (trimmed ? "没有匹配的节目" : "暂无节目") : undefined} />
          <ul className="divide-y">
            {displayed.map((episode, index) => {
              const track = queue[index]
              return (
                <li key={episode.id} className="flex items-center gap-2 py-2 text-sm sm:gap-3">
                  <Button variant="ghost" size="icon-sm" aria-label={`播放 ${episode.name}`} onClick={() => player.play(track, queue)}>{player.current?.commentId === track.commentId ? <AudioLines /> : <Play />}</Button>
                  {track.cover && <img src={track.cover} alt="" className="hidden size-10 rounded-md object-cover sm:block" loading="lazy" />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{episode.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{[episode.createTime !== undefined ? new Date(episode.createTime).toLocaleDateString("zh-CN") : undefined, episode.listenerCount !== undefined ? `${count.format(episode.listenerCount)} 次播放` : undefined].filter(Boolean).join(" · ")}</div>
                  </div>
                  {track.duration !== undefined && <span className="text-xs text-muted-foreground">{Math.floor(track.duration / 60)}:{String(Math.floor(track.duration % 60)).padStart(2, "0")}</span>}
                  <Button variant="ghost" size="icon-sm" aria-label={`将 ${episode.name} 加入播放队列`} onClick={() => player.enqueue(track)}><ListPlus /></Button>
                  <Link className="p-1 text-xs text-muted-foreground hover:text-foreground" href={`/comment?id=${episode.id}&type=4`}>评论</Link>
                </li>
              )
            })}
          </ul>
          {programs.hasNextPage && !programs.isFetchNextPageError && <Button className="justify-self-start" variant="outline" disabled={programs.isFetching} onClick={() => { void programs.fetchNextPage() }}>加载更多节目</Button>}
        </TabsContent>
        <TabsContent className="pt-4" value="comments"><CommentPanel id={id} type={7} /></TabsContent>
      </Tabs>
    </div>
  )
}

export function RadioPage() {
  const [id] = useQueryState("id", parseAsString)
  return id ? <RadioDetail key={id} id={id} /> : redirect("/403")
}
