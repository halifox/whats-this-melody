"use client"

import { useState, type ReactNode } from "react"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Heart, ListPlus, LogIn } from "lucide-react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Button, buttonVariants } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { LoadingStatus } from "@/components/ui/loading-status"
import { toast } from "@/components/ui/toast"
import { CatalogGrid, CatalogState, CatalogTracks } from "@/features/catalog/catalog-content"
import { PageHeader } from "@/features/shell/page-header"
import { useQqAccount, useQqLogin } from "./qq-account"
import type { PlayerTrack } from "@/features/player/player-context"
import { field, qqDetailPath, qqEntries, qqRequest, qqTracks, record, rows, type QqData } from "./qq-api"

function QqLibraryAccess({ title, children }: { title: string; children: ReactNode }) {
  const account = useQqAccount()
  const openLogin = useQqLogin()
  return <div className="flex flex-col gap-4">
    <PageHeader title={title} />
    <CatalogState pending={account.isPending} fallback={<LoadingStatus label="正在检查账号" />} error={account.error} retry={account.refetch}>
      {account.signedIn ? children : <Button className="self-start" onClick={openLogin}>
        <LogIn data-icon="inline-start" />登录 QQ 音乐
      </Button>}
    </CatalogState>
  </div>
}

function PrivateTrackList({ path }: { path: string }) {
  const fm = path === "user/personal-fm"
  const query = useInfiniteQuery({
    queryKey: ["qq", "private", path], initialPageParam: fm ? 1 : 0, retry: false,
    queryFn: ({ signal, pageParam }) => qqRequest(path, fm ? { page: pageParam } : { offset: pageParam, limit: 100 }, signal),
    getNextPageParam: (last, _pages, page) => fm ? Number(last.nextPage) || undefined
      : last.more === true && rows(last.songs).length ? page + rows(last.songs).length : undefined,
  })
  const tracks = qqTracks(query.data?.pages.flatMap((page) => rows(page.songs)))
  return <>
    <CatalogState error={query.data ? undefined : query.error} retry={query.refetch} empty={!query.isPending && tracks.length === 0}>
      <CatalogTracks tracks={tracks} loading={query.isPending} trackActions={(track) => <QqTrackActions track={track} liked={path === "user/liked-songs"} />} />
    </CatalogState>
    {query.hasNextPage && <Button variant="outline" className="self-center" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
      {query.isFetchingNextPage ? "加载中" : fm ? "加载下一批推荐" : "加载更多"}
    </Button>}
    {query.data && query.isFetchNextPageError && <p role="alert">未能加载下一批，可以重试。</p>}
  </>
}

export function QqPrivateTracks({ title, path }: { title: string; path: string }) {
  return <QqLibraryAccess title={title}><PrivateTrackList path={path} /></QqLibraryAccess>
}

function useQqWrite() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body: QqData }) => qqRequest(path, {}, undefined, body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["qq"], predicate: (query) => query.queryKey[1] === "private" })
      toast.add({ title: "操作完成", type: "success" })
    },
    onError: (error) => { toast.add({ title: error.message, type: "error" }) },
  })
}

export function useQqUserPlaylists(accountId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["qq", "private", "playlists", accountId], enabled: enabled && accountId !== undefined, retry: false,
    queryFn: async ({ signal }) => {
      const first = await qqRequest("user/playlist", {}, signal)
      const entries = rows(first.playlist)
      let offset = Number(first.nextFavoriteOffset)
      const visited = new Set<number>()
      while (offset > 0 && !visited.has(offset)) {
        visited.add(offset)
        const page = await qqRequest("user/playlist", { favoriteOffset: offset }, signal)
        entries.push(...rows(page.playlist))
        offset = Number(page.nextFavoriteOffset)
      }
      return entries
    },
  })
}

function PlaylistEditor({ playlist, onClose }: { playlist?: QqData; onClose: () => void }) {
  const write = useQqWrite()
  const name = field(playlist?.title, playlist?.dirName, playlist?.dir_name, playlist?.diss_name, playlist?.name)
  const id = field(playlist?.tid, playlist?.id)
  return <form className="flex flex-col gap-4" onSubmit={(event) => {
    event.preventDefault()
    const next = String(new FormData(event.currentTarget).get("name") ?? "").trim()
    if (!next) return
    write.mutate({ path: id ? "user/playlist/rename" : "user/playlist/create", body: id ? { tid: id, name: next } : { name: next } },
      { onSuccess: onClose })
  }}>
    <FieldGroup><Field><FieldLabel htmlFor="qq-playlist-name">歌单名称</FieldLabel>
      <Input autoFocus required id="qq-playlist-name" name="name" maxLength={20} defaultValue={name} />
    </Field></FieldGroup>
    <DialogFooter>
      <Button variant="outline" type="button" onClick={onClose}>取消</Button>
      <Button type="submit" disabled={write.isPending}>保存</Button>
    </DialogFooter>
  </form>
}

function Collection() {
  const tab = useSearchParams().get("tab") === "albums" ? "albums" : "playlists"
  const [editor, setEditor] = useState<QqData | true>()
  const [deleting, setDeleting] = useState<QqData>()
  const { accountId } = useQqAccount(tab === "playlists")
  const playlists = useQqUserPlaylists(accountId, tab === "playlists")
  const albums = useInfiniteQuery({
    queryKey: ["qq", "private", "albums"], enabled: tab === "albums", retry: false, initialPageParam: 0,
    queryFn: ({ signal, pageParam }) => qqRequest("user/albums", { offset: pageParam, limit: 50 }, signal),
    getNextPageParam: (last, _pages, offset) => last.more === true && rows(last.albums).length ? offset + rows(last.albums).length : undefined,
  })
  const write = useQqWrite()
  const owned = (playlists.data ?? []).filter(isOwnedPlaylist)
  return <>
    <div className="flex flex-wrap items-center gap-2">
      <Link className={buttonVariants({ variant: tab === "playlists" ? "secondary" : "outline" })} href="/qq/library"
        aria-current={tab === "playlists" ? "page" : undefined}>歌单</Link>
      <Link className={buttonVariants({ variant: tab === "albums" ? "secondary" : "outline" })} href="/qq/library?tab=albums"
        aria-current={tab === "albums" ? "page" : undefined}>专辑</Link>
      {tab === "playlists" && <Button variant="outline" onClick={() => setEditor(true)}><ListPlus data-icon="inline-start" />新建歌单</Button>}
    </div>
    {tab === "playlists" ? <CatalogState pending={playlists.isPending} fallback={<LoadingStatus label="正在加载歌单" />} error={playlists.error} retry={playlists.refetch}>
      <CatalogGrid kind="playlist" entries={qqEntries("playlist", playlists.data)} href={(entry) => {
        const isOwned = owned.some((item) => field(item.tid, item.id) === String(entry.id))
        return qqLibraryPlaylistHref(entry, isOwned)
      }} />
      {owned.length > 0 && <section className="flex flex-col gap-2" aria-label="管理自建歌单">
        <h2 className="text-lg font-semibold">管理自建歌单</h2>
        {owned.map((entry) => <div key={field(entry.tid, entry.id)} className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate">{field(entry.title, entry.dirName, entry.dir_name, entry.diss_name, entry.name)}</span>
          <Button variant="outline" size="sm" onClick={() => setEditor(entry)}>改名</Button>
          <Button variant="outline" size="sm" onClick={() => setDeleting(entry)}>删除</Button>
        </div>)}
      </section>}
    </CatalogState> : <CatalogState pending={albums.isPending} fallback={<LoadingStatus label="正在加载专辑" />} error={albums.error} retry={albums.refetch}>
      <CatalogGrid kind="album" entries={qqEntries("album", albums.data?.pages.flatMap((page) => rows(page.albums)))} href={(entry) => qqDetailPath("album", entry.id)} />
      {albums.hasNextPage && <Button variant="outline" disabled={albums.isFetchingNextPage} onClick={() => void albums.fetchNextPage()}>加载更多</Button>}
    </CatalogState>}
    <Dialog open={Boolean(editor)} onOpenChange={(open) => { if (!open) setEditor(undefined) }}>
      <DialogContent><DialogHeader><DialogTitle>{editor === true ? "新建 QQ 音乐歌单" : "修改歌单名称"}</DialogTitle></DialogHeader>
        {editor && <PlaylistEditor playlist={editor === true ? undefined : editor} onClose={() => setEditor(undefined)} />}
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open && !write.isPending) setDeleting(undefined) }}>
      <DialogContent><DialogHeader><DialogTitle>删除 QQ 音乐歌单</DialogTitle>
        <DialogDescription>此操作会删除账号中的自建歌单。</DialogDescription></DialogHeader>
        <DialogFooter><Button variant="outline" disabled={write.isPending} onClick={() => setDeleting(undefined)}>取消</Button>
          <Button variant="destructive" disabled={write.isPending} onClick={() => {
            if (deleting) write.mutate({ path: "user/playlist/delete", body: { tid: field(deleting.tid, deleting.id) } }, { onSuccess: () => setDeleting(undefined) })
          }}>删除歌单</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>
}

export function qqLibraryPlaylistHref({ id, name }: { id: string | number; name: string }, owned: boolean) {
  const href = qqDetailPath("playlist", id)
  return owned ? `${href}&${new URLSearchParams({ owned: "1", title: name })}` : href
}

export function isQqLikedSongsPlaylist(item: QqData) {
  return item.isFavorite !== true && Number(item.dirid ?? item.dirId ?? item.dir_id) === 201
}

export function isOwnedPlaylist(item: QqData) {
  const directory = Number(item.dirid ?? item.dirId ?? item.dir_id)
  return item.isFavorite !== true && (item.dirType === 0 || item.dirType === undefined) && Number.isInteger(directory) && directory > 0 && directory < 200
}

export function QqLibrary() {
  return <QqLibraryAccess title="我的收藏"><Collection /></QqLibraryAccess>
}

function useQqSongLike(track: PlayerTrack, enabled: boolean, liked = false) {
  const write = useQqWrite()
  const id = track.qqSongId
  const likedStatus = useQuery({
    queryKey: ["qq", "private", "song-like", track.id], enabled: enabled && Boolean(id), retry: false,
    queryFn: async ({ signal }) => {
      const response = await qqRequest("user/subscription-status", { type: "song", ids: track.id }, signal)
      return field(rows(response.items)[0]?.status)
    },
  })
  const currentLiked = likedStatus.data === "subscribed" || (likedStatus.data !== "not-subscribed" && liked)
  const canToggle = !write.isPending && !likedStatus.isPending && (liked || ["subscribed", "not-subscribed"].includes(likedStatus.data ?? ""))

  function toggle(onSuccess?: () => void) {
    if (!id || !canToggle) return
    write.mutate({ path: "user/song/like", body: { song: { id, mid: track.id, type: 0 }, liked: !currentLiked } }, { onSuccess })
  }

  return { currentLiked, canToggle, isPending: write.isPending, error: likedStatus.error, toggle }
}

export function QqSongLikeButton({ track }: { track: PlayerTrack }) {
  const account = useQqAccount(Boolean(track.qqSongId))
  const openLogin = useQqLogin()
  const like = useQqSongLike(track, account.signedIn)
  if (!track.qqSongId) return null
  const liked = account.signedIn && like.currentLiked
  const label = liked ? "取消喜欢" : "喜欢"
  return <Button size="icon" variant={liked ? "secondary" : "ghost"} aria-pressed={liked} aria-label={label}
    title={like.error ? "无法检查红心状态" : label} disabled={account.isPending || (account.signedIn && !like.canToggle)} onClick={() => {
      if (account.signedIn) like.toggle()
      else openLogin()
    }}><Heart className={liked ? "fill-current text-primary" : undefined} /></Button>
}

export function QqTrackActions({ track, liked = false, removeFrom }: { track: PlayerTrack; liked?: boolean; removeFrom?: string }) {
  const [open, setOpen] = useState(false)
  const account = useQqAccount(open)
  const openLogin = useQqLogin()
  const write = useQqWrite()
  const playlists = useQqUserPlaylists(account.accountId, open)
  const like = useQqSongLike(track, open && account.signedIn, liked)
  const busy = write.isPending || like.isPending
  const id = track.qqSongId
  if (!id) return null
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger render={<Button size="icon-sm" variant="ghost" aria-label={`${track.title} 的 QQ 音乐收藏操作`} />}>
      <Heart className={like.currentLiked ? "fill-current text-primary" : undefined} />
    </DialogTrigger>
    <DialogContent>
      <DialogHeader><DialogTitle>{track.title}</DialogTitle></DialogHeader>
      <Link className={buttonVariants({ variant: "ghost" })} href={`/qq/song?id=${track.id}`} onClick={() => setOpen(false)}>歌曲信息与评论</Link>
      {account.signedIn ? <div className="flex flex-col gap-2">
        <Button variant="outline" disabled={busy || !like.canToggle} onClick={() => like.toggle(() => setOpen(false))}>
          {like.currentLiked ? "从我喜欢中移除" : "添加到我喜欢"}
        </Button>
        {like.error && <p role="alert" className="text-sm text-muted-foreground">无法检查红心状态</p>}
        {removeFrom && <Button variant="outline" disabled={busy} onClick={() => write.mutate({
          path: "user/playlist/tracks", body: { tid: removeFrom, op: "del", songs: [{ id, type: 0 }] },
        }, { onSuccess: () => setOpen(false) })}>从当前歌单移除</Button>}
        <CatalogState pending={playlists.isPending} fallback={<LoadingStatus label="正在加载自建歌单" />} error={playlists.error} retry={playlists.refetch}>
          {playlists.data?.filter(isOwnedPlaylist).map((playlist) => {
            const tid = field(playlist.tid, playlist.id)
            return <Button key={tid} variant="outline" disabled={busy} onClick={() => write.mutate({
              path: "user/playlist/tracks", body: { tid, op: "add", songs: [{ id, type: 0 }] },
            }, { onSuccess: () => setOpen(false) })}>添加到 {field(playlist.title, playlist.dirName, playlist.dir_name, playlist.diss_name, playlist.name)}</Button>
          })}
        </CatalogState>
      </div> : account.isPending ? <LoadingStatus label="正在检查登录状态" />
        : <Button onClick={() => { setOpen(false); openLogin() }}>登录 QQ 音乐</Button>}
    </DialogContent>
  </Dialog>
}

function OwnedTracks({ id }: { id: string }) {
  const query = useInfiniteQuery({
    queryKey: ["qq", "private", "playlist-detail", id], initialPageParam: 0, retry: false,
    queryFn: ({ signal, pageParam }) => qqRequest("user/playlist-detail", { tid: id, offset: pageParam, limit: 100 }, signal),
    getNextPageParam: (last, _pages, offset) => last.more === true && rows(last.songs).length ? offset + rows(last.songs).length : undefined,
  })
  return <>
    <CatalogState error={query.error} retry={query.refetch}>
      <CatalogTracks tracks={qqTracks(query.data?.pages.flatMap((page) => rows(page.songs)))} loading={query.isPending}
        trackActions={(track) => <QqTrackActions track={track} removeFrom={id} />} />
    </CatalogState>
    {query.hasNextPage && <Button variant="outline" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>加载更多</Button>}
  </>
}

export function QqOwnedPlaylist({ id, title }: { id: string; title?: string }) {
  return <QqLibraryAccess title={title || "我的歌单"}><OwnedTracks id={id} /></QqLibraryAccess>
}

function CloudTracks() {
  const query = useInfiniteQuery({
    queryKey: ["qq", "private", "cloud"], initialPageParam: 0, retry: false,
    queryFn: ({ signal, pageParam }) => qqRequest("user/cloud", { offset: pageParam, limit: 100 }, signal),
    getNextPageParam: (last, _pages, offset) => last.hasMore === true && rows(last.data).length ? offset + rows(last.data).length : undefined,
  })
  const entries = query.data?.pages.flatMap((page) => rows(page.data)) ?? []
  const playable = qqTracks(entries.filter((item) => item.playable === true).map((item) => record(item.song)))
  const files = entries.filter((item) => item.playable !== true)
  return <CatalogState error={query.data ? undefined : query.error} retry={query.refetch} empty={!query.isPending && !entries.length}>
    {(query.isPending || playable.length > 0) && <CatalogTracks tracks={playable} loading={query.isPending} />}
    {files.length > 0 && <section className="flex flex-col gap-3" aria-label="云盘文件">
      <h2 className="text-lg font-semibold">仅可查看的文件</h2>
      <ul className="divide-y">{files.map((item, index) => <li key={`${field(item.fileName)}:${index}`} className="wrap-anywhere py-2">
        {field(item.fileName, record(item.song).name) || "未命名文件"}
      </li>)}</ul>
    </section>}
    {query.hasNextPage && <Button variant="outline" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>加载更多</Button>}
  </CatalogState>
}

export function QqCloud() {
  return <QqLibraryAccess title="QQ 音乐云盘"><CloudTracks /></QqLibraryAccess>
}

export function QqSubscription({ kind, id }: { kind: "playlist" | "album"; id: string }) {
  const openLogin = useQqLogin()
  const account = useQqAccount()
  const cache = useQueryClient()
  const write = useQqWrite()
  const queryKey = ["qq", "private", "subscription", kind, id]
  const status = useQuery({
    queryKey, enabled: account.signedIn, retry: false,
    queryFn: async ({ signal }) => {
      const result = await qqRequest("user/subscription-status", { type: kind, ids: id }, signal)
      return field(rows(result.items)[0]?.status)
    },
  })
  if (account.isPending || (account.signedIn && status.isPending)) return null
  if (!account.signedIn) return <Button variant="outline" onClick={openLogin}>登录后收藏</Button>
  if (status.data !== "subscribed" && status.data !== "not-subscribed") return null
  const subscribed = status.data === "subscribed"
  return <Button variant="outline" disabled={write.isPending} onClick={() => {
    write.mutate({
      path: `user/${kind}/subscribe`,
      body: { [kind === "playlist" ? "tid" : "id"]: id, subscribed: !subscribed },
    }, { onSuccess: () => cache.invalidateQueries({ queryKey }) })
  }}><Heart data-icon="inline-start" />{subscribed ? "取消收藏" : `收藏${kind === "album" ? "专辑" : "歌单"}`}</Button>
}
