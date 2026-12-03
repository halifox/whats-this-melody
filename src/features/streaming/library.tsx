'use client'

import { PageHeader } from "@/features/shell/page-header"
import { parseAsString, useQueryState } from "nuqs"
import { useEffect, useMemo, useState } from "react"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, ListMusic, ListPlus, Plus, RefreshCw, Server } from "lucide-react"
import Link from "next/link"
import { CatalogState, CatalogTracks, Cover } from "@/features/catalog/catalog-content"
import { RefreshResourceButton, ResourceHeader } from "@/features/catalog/resource-header"
import { Combobox, ComboboxInput, ComboboxContent, ComboboxList, ComboboxItem, ComboboxEmpty, ComboboxTrigger, ComboboxValue, ComboboxGroup } from "@/components/ui/combobox"
import { streamingSections } from "./sections"
import { CategoryNavigation } from "@/features/shell/category-navigation"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { usePlayer } from "@/features/player/player-context"
import type { PlayerTrack } from "@/features/player/engine/player"
import { createStreamingProvider } from "./providers"
import type { ServerConfig } from "./providers"
import { ServerEditor, ServerError } from "./server-settings"
import {
  connectServer, disconnectServer, resolveStreamingCollectionArtwork, serverLabels, useStreamingServers,
} from "./servers"

const sections = streamingSections
type Section = keyof typeof sections
const emptyTracks: PlayerTrack[] = []

function QueueActions({ track }: { track: PlayerTrack }) {
  const { playNext } = usePlayer()
  return <DropdownMenu>
    <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`${track.title} 的队列操作`} />}><ListPlus /></DropdownMenuTrigger>
    <DropdownMenuContent align="end"><DropdownMenuGroup>
      <DropdownMenuItem onClick={() => playNext(track)}>下一首播放</DropdownMenuItem>
    </DropdownMenuGroup></DropdownMenuContent>
  </DropdownMenu>
}

function Tracks({ tracks, loading, playAllInHeader }: { tracks: PlayerTrack[]; loading: boolean; playAllInHeader?: boolean }) {
  if (loading && !tracks.length) return <LoadingRows />
  return <CatalogTracks tracks={tracks} playAllInHeader={playAllInHeader} filterable trackActions={(track) => <QueueActions track={track} />} />
}

function LoadingRows() {
  return (
    <div role="status" aria-busy="true" aria-label="正在读取曲库" className="flex flex-col gap-2">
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
  tracks: PlayerTrack[]
  section: "artists" | "albums"
  loading: boolean
}) {
  const [selection, setSelection] = useQueryState("group", parseAsString.withOptions({ history: "push" }))
  const groups = useMemo(() => groupTracks(tracks, section), [section, tracks])
  const selected = groups.find((group) => group.key === selection) ?? groups[0]
  if (!selected) return <Tracks tracks={emptyTracks} loading={loading} />
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <FieldGroup className="max-w-sm">
        <Field>
          <FieldLabel id="streaming-group-label" htmlFor="streaming-group">选择{sections[section]}</FieldLabel>
          <Combobox items={groups} value={selected} onValueChange={(group) => { if (group) void setSelection(group.key) }}
            itemToStringLabel={(group) => group.name} itemToStringValue={(group) => group.key}>
            <ComboboxTrigger id="streaming-group" aria-labelledby="streaming-group-label" render={<Button variant="outline" className="w-full justify-between" />}>
              <span className="truncate"><ComboboxValue /></span>
            </ComboboxTrigger>
            <ComboboxContent>
              <ComboboxInput aria-label={`搜索${sections[section]}`} placeholder={`搜索${sections[section]}`} showTrigger={false} />
              <ComboboxEmpty>没有匹配的{sections[section]}</ComboboxEmpty>
              <ComboboxList>{(group) => <ComboboxGroup key={group.key}><ComboboxItem value={group}><span className="truncate" title={group.name}>{group.name}</span></ComboboxItem></ComboboxGroup>}</ComboboxList>
            </ComboboxContent>
          </Combobox>
        </Field>
      </FieldGroup>
      <Card className="min-w-0 gap-3">
        <CardHeader className="flex flex-wrap items-baseline justify-between gap-2">
          <CardTitle><h2 className="wrap-anywhere">{selected.name}</h2></CardTitle>
          <CardDescription>{selected.tracks.length} 首</CardDescription>
        </CardHeader>
        <CardContent><Tracks key={selected.key} tracks={selected.tracks} loading={loading} /></CardContent>
      </Card>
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

function useLibrarySongs(server: ActiveServer | undefined, enabled: boolean) {
  const query = useInfiniteQuery({
    queryKey: ["streaming", server?.id, server?.revision, "songs"],
    enabled: Boolean(server) && enabled,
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
  return <CatalogState pending={playlists.isPending} error={playlists.error} retry={playlists.refetch}>
    {!playlists.data?.length ? <Empty><EmptyHeader><EmptyMedia variant="icon"><ListMusic /></EmptyMedia><EmptyTitle>暂无歌单</EmptyTitle></EmptyHeader></Empty> : (
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        {playlists.data.map((list) => <li key={list.id} className="min-w-0">
          <Link href={`/streaming-playlist?${new URLSearchParams({ id: list.id, server: server.id })}`} className="block h-full">
            <Card size="sm" className="h-full">
              <CardContent><Cover url={resolveStreamingCollectionArtwork(server.id, list.artwork)} className="aspect-square" /></CardContent>
              <CardHeader><CardTitle className="truncate" title={list.name}>{list.name}</CardTitle>
                {list.count !== undefined && <CardDescription>{list.count} 首歌曲</CardDescription>}
              </CardHeader>
            </Card>
          </Link>
        </li>)}
      </ul>
    )}
  </CatalogState>
}

export function StreamingLibrary({ section }: { section: Section }) {
  const { servers, activeServerId } = useStreamingServers()
  const active = servers.find(({ id }) => id === activeServerId)
  const [editor, setEditor] = useState<"new" | "active" | undefined>()
  const queryClient = useQueryClient()
  const { query, tracks } = useLibrarySongs(active, section !== "playlists")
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
    <section aria-labelledby="streaming-title" className="flex min-w-0 flex-col gap-5">
      <PageHeader id="streaming-title" title="流媒体" />
      <CategoryNavigation label="流媒体分类" sections={Object.entries(sections).map(([key, label]) => ({ label, href: `/streaming/${key}`, active: section === key }))} />
      <Card className="gap-3">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
            <CardTitle><h2>服务器</h2></CardTitle>
            {active && <CardDescription>{serverLabels[active.type]}{section !== "playlists" && query.data ? ` · ${tracks.length} 首歌曲` : ""}</CardDescription>}
          </div>
          <CardAction className="flex min-w-0 max-w-full flex-wrap items-center gap-2 self-auto">
            {!!servers.length && (
              <FieldGroup className="w-40 max-w-full">
                <Field data-disabled={connection.isPending}>
                  <FieldLabel htmlFor="streaming-server-select" className="sr-only">选择服务器</FieldLabel>
                  <Select value={active?.id ?? null} disabled={connection.isPending} onValueChange={(id) => { if (id && id !== active?.id) connection.mutate(id) }}>
                    <SelectTrigger id="streaming-server-select" className="w-full">
                      <SelectValue className="truncate" placeholder="选择服务器">{active?.name}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>{servers.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </FieldGroup>
            )}
            {active && <Button variant="outline" size="icon-sm" aria-label="刷新流媒体" title="刷新流媒体" onClick={refresh}><RefreshCw /></Button>}
            {active && <Button variant="outline" size="sm" onClick={() => setEditor("active")}>编辑服务器</Button>}
            <Button variant={servers.length ? "ghost" : "default"} size="sm" onClick={() => setEditor("new")}><Plus data-icon="inline-start" />添加服务器</Button>
            {active && <Button variant="ghost" size="sm" disabled={connection.isPending} onClick={() => connection.mutate(null)}>断开连接</Button>}
          </CardAction>
        </CardHeader>
        {connection.error && <CardContent><ServerError error={connection.error} /></CardContent>}
      </Card>
      {!active ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><Server /></EmptyMedia>
            <EmptyTitle>{servers.length ? "请选择一个服务器连接。" : "连接你的流媒体服务器后即可浏览音乐库。"}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : section === "playlists" ? <PlaylistCards server={active} /> : (
        <>
          {query.error && <div className="flex flex-col items-start gap-2"><ServerError error={query.error} />{query.data && <p role="status">刷新失败，正在显示已读取的曲库。</p>}<Button variant="outline" onClick={() => void query.refetch()}>重试读取曲库</Button></div>}
          {query.isFetchingNextPage && <p role="status">正在读取更多歌曲…</p>}
          {(query.data || !query.isError) && (section === "songs"
            ? <Tracks key={active.id} tracks={tracks} loading={query.isPending} />
            : <GroupedTracks key={`${active.id}:${section}`} tracks={tracks} section={section} loading={query.isPending} />)}
        </>
      )}
      {editor && <ServerEditor server={editor === "active" ? active : undefined} select close={() => setEditor(undefined)} />}
    </section>
  )
}

function PlaylistDetail({ server, id }: { server: ActiveServer; id: string }) {
  const playlists = usePlaylists(server)
  const list = playlists.data?.find((entry) => entry.id === id)
  const query = useQuery({
    queryKey: ["streaming", server.id, server.revision, "playlist", id],
    queryFn: ({ signal }) => createStreamingProvider(server).playlistTracks(id, signal),
  })
  const tracks = query.data ?? emptyTracks
  return <>
    <ResourceHeader name={list?.name ?? "流媒体歌单"} tracks={query.data} cover={resolveStreamingCollectionArtwork(server.id, list?.artwork)}
      description={list?.description} details={<><span className="wrap-anywhere">{server.name}</span>{query.data && <span>{tracks.length} 首歌曲</span>}</>}
      headerAction={<RefreshResourceButton label="刷新歌单" refreshing={query.isFetching || playlists.isFetching}
        refresh={() => { void query.refetch(); void playlists.refetch() }} />} />
    {playlists.error && <div className="flex flex-col items-start gap-2"><ServerError error={playlists.error} /><Button variant="outline" onClick={() => void playlists.refetch()}>重试读取歌单信息</Button></div>}
    {query.error && <div className="flex flex-col items-start gap-2"><ServerError error={query.error} />{query.data && <p role="status">刷新失败，正在显示已读取的歌曲。</p>}<Button variant="outline" onClick={() => void query.refetch()}>重试读取歌曲</Button></div>}
    {(query.data || !query.isError) && <Tracks tracks={tracks} loading={query.isPending} playAllInHeader />}
  </>
}

export function StreamingPlaylist() {
  const [id] = useQueryState("id", parseAsString)
  const [requestedServer] = useQueryState("server", parseAsString)
  const { servers, activeServerId } = useStreamingServers()
  const server = servers.find((item) => item.id === (requestedServer ?? activeServerId))
  const connected = !!server && server.id === activeServerId
  const connection = useMutation({ mutationFn: () => server ? connectServer(server) : Promise.resolve() })
  return (
    <section className="flex min-w-0 flex-col gap-5">
      <Link className={buttonVariants({ variant: "ghost", className: "self-start" })} href="/streaming/playlists"><ArrowLeft data-icon="inline-start" />流媒体歌单</Link>
      {connected && id ? <PlaylistDetail key={`${server.id}:${server.revision}:${id}`} server={server} id={id} /> : <>
        <PageHeader title="流媒体歌单" />
        <Empty><EmptyHeader><EmptyMedia variant="icon"><ListMusic /></EmptyMedia>
          <EmptyTitle>{!id ? "缺少歌单 ID。" : requestedServer && !server ? "此歌单的服务器已不可用。" : "请先连接此歌单的流媒体服务器。"}</EmptyTitle>
        </EmptyHeader><EmptyContent>
          {server && id ? <Button disabled={connection.isPending} onClick={() => connection.mutate()}>{connection.isPending ? "正在连接…" : `连接 ${server.name}`}</Button> : <Link className={buttonVariants({ variant: "outline" })} href="/streaming/playlists">管理服务器</Link>}
        </EmptyContent></Empty>
        <ServerError error={connection.error} />
      </>}
    </section>
  )
}
