'use client'

import { useEffect, useMemo, useState } from "react"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, Disc3, ListMusic, ListPlus, Music2, Play, Plus, RefreshCw, Server } from "lucide-react"
import Link from "next/link"
import { NavLink } from "@/features/shell/nav-link"
import { useSearchParams } from "next/navigation"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { usePlayer } from "@/features/player/player-context"
import type { PlayerTrack } from "@/features/player/engine/player"
import { createStreamingProvider } from "./providers"
import type { ServerConfig } from "./providers"
import { ServerEditor, ServerError } from "./server-settings"
import {
  connectServer, disconnectServer, resolveStreamingArtwork, resolveStreamingCollectionArtwork, serverLabels, useStreamingServers,
} from "./servers"

const sections = { songs: "单曲", artists: "歌手", albums: "专辑", playlists: "歌单" } as const
type Section = keyof typeof sections
const emptyTracks: readonly PlayerTrack[] = []

function formatDuration(duration: number | undefined) {
  if (duration === undefined || !Number.isFinite(duration)) return "—"
  return `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, "0")}`
}

function Artwork({ url, className = "size-9" }: { url?: string; className?: string }) {
  const [failedUrl, setFailedUrl] = useState<string>()
  return (
    <div className={`grid shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground ${className}`}>
      {url && url !== failedUrl
        ? <img src={url} alt="" referrerPolicy="no-referrer" loading="lazy" onError={() => setFailedUrl(url)} className="size-full object-cover" />
        : <Music2 aria-hidden className="size-1/4 min-w-3" />}
    </div>
  )
}

function Tracks({ tracks, loading }: { tracks: readonly PlayerTrack[]; loading: boolean }) {
  const { current, play, enqueue, playNext } = usePlayer()
  const [limit, setLimit] = useState(120)
  if (loading && !tracks.length) return <LoadingRows />
  if (!tracks.length) return <p className="py-8 text-center text-sm text-muted-foreground">暂无歌曲</p>
  return (
    <div className="space-y-3">
      <ul aria-label="歌曲列表" className="divide-y rounded-lg border">
        {tracks.slice(0, limit).map((track, index) => (
          <li key={`${track.id}:${index}`} className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-2 px-2 py-2 sm:grid-cols-[auto_minmax(0,2fr)_minmax(0,1fr)_auto_auto] sm:px-3">
            <Button variant="ghost" size="icon-lg" aria-label={`播放 ${track.title}`} onClick={() => void play(track, tracks)} className="p-0">
              <Artwork url={resolveStreamingArtwork(track)} />
            </Button>
            <div className="min-w-0">
              <Button variant="ghost" title={track.title} className="block h-auto max-w-full truncate px-0 hover:bg-transparent hover:text-primary" onClick={() => void play(track, tracks)}>
                <span className={current?.id === track.id ? "text-primary" : ""}>{track.title}</span>
              </Button>
              <p className="truncate text-xs text-muted-foreground">{track.artists.map(({ name }) => name).join("、") || "未知歌手"}</p>
            </div>
            <span className="hidden truncate text-sm text-muted-foreground sm:block">{track.album?.name ?? "—"}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{formatDuration(track.duration)}</span>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`${track.title} 的队列操作`} />}>
                <ListPlus />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => playNext(track)}>下一首播放</DropdownMenuItem>
                <DropdownMenuItem onClick={() => enqueue(track)}>添加到播放队列</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        ))}
      </ul>
      {tracks.length > limit && <Button variant="outline" onClick={() => setLimit(limit + 120)}>显示更多歌曲</Button>}
    </div>
  )
}

function LoadingRows() {
  return (
    <div aria-busy="true" aria-label="正在读取曲库" className="space-y-2">
      {Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-12 w-full" />)}
    </div>
  )
}

function groupTracks(tracks: readonly PlayerTrack[], section: "artists" | "albums") {
  const groups = new Map<string, { key: string; name: string; tracks: PlayerTrack[] }>()
  for (const track of tracks) {
    const labels = section === "artists"
      ? track.artists.length ? track.artists : [{ name: "未知歌手" }]
      : [track.album ?? { name: "未知专辑" }]
    const labelsForTrack = new Set<string>()
    for (const label of labels) {
      const key = label.id ?? label.name
      if (labelsForTrack.has(key)) continue
      labelsForTrack.add(key)
      const existing = groups.get(key)
      if (existing) existing.tracks.push(track)
      else groups.set(key, { key, name: label.name, tracks: [track] })
    }
  }
  return Array.from(groups.values()).sort((a, b) => a.name.localeCompare(b.name, "zh-CN"))
}

function GroupedTracks({ tracks, section, loading }: {
  tracks: readonly PlayerTrack[]
  section: "artists" | "albums"
  loading: boolean
}) {
  const player = usePlayer()
  const [selection, setSelection] = useState("")
  const groups = useMemo(() => groupTracks(tracks, section), [section, tracks])
  const selected = groups.find((group) => group.key === selection) ?? groups[0]
  if (!selected) return <Tracks tracks={emptyTracks} loading={loading} />
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(9rem,14rem)_minmax(0,1fr)]">
      <ul aria-label={sections[section]} className="flex max-h-[60vh] gap-1 overflow-auto lg:block lg:space-y-1">
        {groups.map((group) => (
          <li key={group.key} className="min-w-0 shrink-0">
            <Button variant={group.key === selected.key ? "secondary" : "ghost"} className="max-w-52 justify-start lg:w-full"
              aria-pressed={group.key === selected.key} onClick={() => setSelection(group.key)} title={group.name}>
              {section === "albums" ? <Disc3 /> : <Music2 />}
              <span className="truncate">{group.name}</span>
            </Button>
          </li>
        ))}
      </ul>
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">{selected.name}</h2>
          <span className="text-sm text-muted-foreground">{selected.tracks.length} 首</span>
          <Button variant="outline" size="sm" onClick={() => void player.play(selected.tracks[0], selected.tracks)}><Play /> 播放</Button>
        </div>
        <Tracks key={selected.key} tracks={selected.tracks} loading={loading} />
      </div>
    </div>
  )
}

type ActiveServer = ServerConfig & { revision?: string }

function usePlaylists(server: ActiveServer | undefined, enabled = true) {
  return useQuery({
    queryKey: ["streaming", server?.id, server?.revision, "playlists"],
    enabled: Boolean(server) && enabled,
    queryFn: ({ signal }) => createStreamingProvider(server!).playlists(signal),
    staleTime: 5 * 60_000,
  })
}

function useLibrarySongs(server: ActiveServer | undefined) {
  const query = useInfiniteQuery({
    queryKey: ["streaming", server?.id, server?.revision, "songs"],
    enabled: Boolean(server),
    queryFn: ({ pageParam, signal }) => createStreamingProvider(server!).songs({ offset: pageParam, limit: 500, signal }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const previous = pages.at(-2)
      if (previous?.tracks.length === last.tracks.length &&
        last.tracks.every((track, index) => track.id === previous.tracks[index].id)) return undefined
      return last.nextOffset
    },
    staleTime: 5 * 60_000,
  })
  const { fetchNextPage, hasNextPage, isFetching, isError, isEnabled } = query
  useEffect(() => {
    if (isEnabled && hasNextPage && !isFetching && !isError) void fetchNextPage()
  }, [fetchNextPage, hasNextPage, isFetching, isError, isEnabled])

  const tracks = useMemo(() => {
    const unique = new Map<string, PlayerTrack>()
    for (const { tracks } of query.data?.pages ?? []) {
      for (const track of tracks) if (!unique.has(track.id)) unique.set(track.id, track)
    }
    return Array.from(unique.values())
  }, [query.data])
  return { query, tracks }
}

function PlaylistCards({ server }: { server: ActiveServer }) {
  const playlists = usePlaylists(server)
  if (playlists.isPending) return <LoadingRows />
  if (playlists.isError) return <ServerError error={playlists.error} />
  if (!playlists.data?.length) return <p className="py-8 text-center text-sm text-muted-foreground">暂无歌单</p>
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
      {playlists.data.map((list) => (
        <Link key={list.id} href={`/streaming-playlist?${new URLSearchParams({ id: list.id })}`}
          className="block min-w-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Artwork url={resolveStreamingCollectionArtwork(server.id, list.artwork)} className="aspect-square w-full border" />
          <p className="mt-2 truncate font-medium" title={list.name}>{list.name}</p>
          {list.count !== undefined && <p className="text-xs text-muted-foreground">{list.count} 首歌曲</p>}
        </Link>
      ))}
    </div>
  )
}

export function StreamingLibrary({ section }: { section: Section }) {
  const { servers, activeServerId } = useStreamingServers()
  const active = servers.find(({ id }) => id === activeServerId)
  const [editor, setEditor] = useState<"new" | "active" | undefined>()
  const queryClient = useQueryClient()
  const player = usePlayer()
  const { query, tracks } = useLibrarySongs(active)
  const connection = useMutation({
    mutationFn: async (id: string | null) => {
      if (!id) return disconnectServer()
      const server = servers.find((saved) => saved.id === id)
      if (server) await connectServer(server)
    },
  })

  function refresh() {
    if (!active) return
    void queryClient.resetQueries({ queryKey: ["streaming", active.id, active.revision, section === "playlists" ? "playlists" : "songs"] })
  }

  return (
    <section aria-labelledby="streaming-title" className="min-w-0 space-y-5">
      <header className="space-y-3">
        <div>
          <h1 id="streaming-title" className="text-3xl font-semibold tracking-tight">流媒体</h1>
          {active && <p className="mt-1 text-sm text-muted-foreground">{serverLabels[active.type]} · {tracks.length} 首歌曲{query.isFetchingNextPage ? " · 正在读取更多歌曲" : ""}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={!tracks.length} onClick={() => void player.play(tracks[0], tracks)}><Play /> 播放全部</Button>
          <Button variant="outline" size="icon" aria-label="刷新流媒体" disabled={!active} onClick={refresh}><RefreshCw /></Button>
          {!!servers.length && (
            <Select value={active?.id ?? null} disabled={connection.isPending} onValueChange={(id) => { if (id && id !== active?.id) connection.mutate(id) }}>
              <SelectTrigger aria-label="选择服务器">
                <SelectValue placeholder="选择服务器">{active?.name}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {servers.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          {active && <Button variant="outline" onClick={() => setEditor("active")}>编辑服务器</Button>}
          <Button variant="ghost" onClick={() => setEditor("new")}><Plus /> 添加服务器</Button>
          {active && <Button variant="ghost" disabled={connection.isPending} onClick={() => connection.mutate(null)}>断开连接</Button>}
        </div>
        <ServerError error={connection.error} />
        <nav aria-label="流媒体分类" className="flex flex-wrap gap-1 border-b pb-2">
          {Object.entries(sections).map(([key, title]) => (
            <NavLink key={key} href={`/streaming/${key}`} className={({ isActive }) => buttonVariants({ variant: isActive ? "secondary" : "ghost" })}>
              {title}
            </NavLink>
          ))}
        </nav>
      </header>
      {!active ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-10 text-center">
          <Server className="size-7 text-muted-foreground" aria-hidden />
          <p className="text-sm text-muted-foreground">{servers.length ? "请选择一个服务器连接。" : "连接你的流媒体服务器后即可浏览音乐库。"}</p>
          {!servers.length && <Button onClick={() => setEditor("new")}>开始流媒体连接</Button>}
        </div>
      ) : section === "playlists" ? <PlaylistCards server={active} /> : (
        <>
          <ServerError error={query.error} />
          {section === "songs"
            ? <Tracks key={active.id} tracks={tracks} loading={query.isPending} />
            : <GroupedTracks key={`${active.id}:${section}`} tracks={tracks} section={section} loading={query.isPending} />}
        </>
      )}
      {editor && <ServerEditor server={editor === "active" ? active : undefined} select close={() => setEditor(undefined)} />}
    </section>
  )
}

function PlaylistDetail({ server, id }: { server: ActiveServer; id: string }) {
  const player = usePlayer()
  const playlists = usePlaylists(server)
  const list = playlists.data?.find((entry) => entry.id === id)
  const query = useQuery({
    queryKey: ["streaming", server.id, server.revision, "playlist", id],
    queryFn: ({ signal }) => createStreamingProvider(server).playlistTracks(id, signal),
  })
  const [search, setSearch] = useState("")
  const tracks = query.data ?? emptyTracks
  const term = search.trim().toLocaleLowerCase()
  const matches = term ? tracks.filter((track) =>
    [track.title, track.album?.name, ...track.artists.map(({ name }) => name)]
      .some((value) => value?.toLocaleLowerCase().includes(term))) : tracks
  return (
    <>
      <header className="flex flex-wrap items-end gap-5">
        <Artwork url={resolveStreamingCollectionArtwork(server.id, list?.artwork)} className="size-32 border" />
        <div className="min-w-0 space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">{list?.name ?? "流媒体歌单"}</h1>
          {list?.description && <p className="text-sm text-muted-foreground">{list.description}</p>}
          <p className="text-sm text-muted-foreground">{server.name} · {tracks.length} 首歌曲</p>
          <div className="flex gap-2">
            <Button disabled={!tracks.length} onClick={() => void player.play(tracks[0], tracks)}><Play /> 播放全部</Button>
            <Button variant="outline" size="icon" aria-label="刷新歌单" disabled={query.isFetching} onClick={() => { void query.refetch(); void playlists.refetch() }}><RefreshCw /></Button>
          </div>
        </div>
      </header>
      <Input type="search" placeholder="搜索歌单中的歌曲" aria-label="搜索歌单中的歌曲" className="max-w-xs" value={search} onChange={(event) => setSearch(event.target.value)} />
      <ServerError error={query.error} />
      {!query.isPending && term && !matches.length
        ? <p className="py-8 text-center text-sm text-muted-foreground">没有匹配的歌曲</p>
        : <Tracks tracks={matches} loading={query.isPending} />}
    </>
  )
}

export function StreamingPlaylist() {
  const params = useSearchParams()
  const id = params.get("id")
  const { servers, activeServerId } = useStreamingServers()
  const server = servers.find((item) => item.id === activeServerId)
  return (
    <section className="space-y-5">
      <Link href="/streaming/playlists" className={buttonVariants({ variant: "ghost" })}><ArrowLeft /> 流媒体歌单</Link>
      {server && id ? <PlaylistDetail key={`${server.id}:${id}`} server={server} id={id} /> : (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><ListMusic />{id ? "请先连接流媒体服务器。" : "缺少歌单 ID。"}</div>
      )}
    </section>
  )
}
