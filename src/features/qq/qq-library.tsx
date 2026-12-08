"use client"

import { useState, type ReactNode } from "react"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Heart, Plus } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { LoadingStatus } from "@/components/ui/loading-status"
import { toast } from "@/components/ui/toast"
import { CatalogGrid, CatalogState } from "@/features/catalog/catalog-content"
import { CatalogNavigation } from "@/features/shell/catalog-navigation"
import { LoadMore } from "@/features/catalog/catalog-pagination"
import { LibraryAccessView, LoginRequired } from "@/features/library/library-access"
import { PlaylistCollectionToolbar } from "@/features/library/library-page"
import { PlaylistPickerList } from "@/features/library/playlist-dialogs"
import { SongActions } from "@/features/song-actions"
import { LibrarySongList } from "@/features/library/library-song-list"
import { useCoverVisible } from "@/features/settings/preferences"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { pageTitles } from "@/lib/page-titles"
import { useQqAccount, useQqLogin } from "./qq-account"
import type { PlayerTrack } from "@/features/player/player-context"
import { field, qqDetailPath, qqEntries, qqRequest, qqTracks, record, rows, type QqData } from "./qq-api"

function QqLibraryAccess({ title, children }: { title: string; children: ReactNode }) {
  const account = useQqAccount()
  const openLogin = useQqLogin()
  return <CatalogState error={account.error} retry={account.refetch}>
    <LibraryAccessView title={title} pending={account.isPending} signedIn={account.signedIn}
      openLogin={openLogin}>{children}</LibraryAccessView>
  </CatalogState>
}

function PrivateTrackList({ path }: { path: string }) {
  const query = useInfiniteQuery({
    queryKey: ["qq", "private", path], initialPageParam: 0, retry: false,
    queryFn: ({ signal, pageParam }) => qqRequest(path, { offset: pageParam, limit: 100 }, signal),
    getNextPageParam: (last, _pages, offset) => last.more === true && rows(last.songs).length
      ? offset + rows(last.songs).length : undefined,
  })
  const tracks = qqTracks(query.data?.pages.flatMap((page) => rows(page.songs)))
  return <>
    <LibrarySongList tracks={tracks} pending={query.isPending} refreshing={query.isFetching}
      error={query.error} retry={query.refetch}
      renderActions={(track, onPlay) => <QqTrackActions track={track} onPlay={onPlay} liked={path === "user/liked-songs"} />} />
    <LoadMore more={query.hasNextPage} busy={query.isFetchingNextPage}
      failed={query.isFetchNextPageError} load={query.fetchNextPage} />
  </>
}

export function QqPrivateTracks({ title, path }: { title: string; path: string }) {
  return <QqLibraryAccess title={title}><PrivateTrackList path={path} /></QqLibraryAccess>
}

export function useQqWrite() {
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

export function QqPlaylistEditor({ playlist, onClose }: { playlist?: QqData; onClose: () => void }) {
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

export function QqCreatePlaylistButton({ compact, onLogin }: { compact?: boolean; onLogin?: () => void }) {
  const [open, setOpen] = useState(false)
  const { signedIn } = useQqAccount()
  const openLogin = useQqLogin()

  function createPlaylist() {
    if (signedIn) setOpen(true)
    else {
      onLogin?.()
      openLogin()
    }
  }

  return <>
    <Button variant="outline" size={compact ? "icon-sm" : "default"} aria-label="新建歌单" onClick={createPlaylist}>
      <Plus data-icon={compact ? undefined : "inline-start"} />{!compact && "新建歌单"}
    </Button>
    {open && <Dialog open onOpenChange={setOpen}>
      <DialogContent><DialogHeader><DialogTitle>新建歌单</DialogTitle></DialogHeader>
        <QqPlaylistEditor onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>}
  </>
}

function Collection() {
  const tab = useSearchParams().get("tab") === "albums" ? "albums" : "playlists"
  const [owned, setOwned] = useState(true)
  const { accountId } = useQqAccount(tab === "playlists")
  const showCover = useCoverVisible("like")
  const playlists = useQqUserPlaylists(accountId, tab === "playlists")
  const albums = useInfiniteQuery({
    queryKey: ["qq", "private", "albums", accountId], enabled: tab === "albums", retry: false, initialPageParam: 0,
    queryFn: ({ signal, pageParam }) => qqRequest("user/albums", { offset: pageParam, limit: 50 }, signal),
    getNextPageParam: (last, _pages, offset) => last.more === true && rows(last.albums).length ? offset + rows(last.albums).length : undefined,
  })
  const playlistItems = (playlists.data ?? []).filter((item) => (isOwnedPlaylist(item) || isQqLikedSongsPlaylist(item)) === owned)
  const albumItems = qqEntries("album", albums.data?.pages.flatMap((page) => rows(page.albums)))
  const playlistEntries = qqEntries("playlist", playlistItems)
  return <>
    <CatalogNavigation root="/qq/library" tabs={{ playlists: "歌单", albums: "专辑" }} active={tab}
      queryTab={{ name: "tab", defaultValue: "playlists" }} />
    {tab === "playlists" ? <>
      <PlaylistCollectionToolbar owned={owned} onChange={setOwned} actions={<QqCreatePlaylistButton />} />
      <CatalogState pending={playlists.isPending} fallback={<CatalogGrid kind="playlist" loadingCount={6} hideCover={!showCover} />}
        error={playlists.error} retry={playlists.refetch} empty={!playlistEntries.length}>
        <CatalogGrid kind="playlist" entries={playlistEntries} hideCover={!showCover} href={(entry) => {
          const item = playlistItems.find((item) => field(item.tid, item.id) === String(entry.id))
          return item && isQqLikedSongsPlaylist(item) ? "/qq/liked" : qqLibraryPlaylistHref(entry, owned)
        }} />
      </CatalogState>
    </> : <CatalogState pending={albums.isPending} fallback={<CatalogGrid kind="album" loadingCount={6} hideCover={!showCover} />}
      error={albums.error} retry={albums.refetch} empty={!albumItems.length}>
      <CatalogGrid kind="album" entries={albumItems} hideCover={!showCover} href={(entry) => qqDetailPath("album", entry.id)} />
      <LoadMore more={albums.hasNextPage} busy={albums.isFetchingNextPage} failed={albums.isFetchNextPageError} load={albums.fetchNextPage} />
    </CatalogState>}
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
  return <QqLibraryAccess title={pageTitles.collection}><Collection /></QqLibraryAccess>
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

export function QqSongLikeMenuItem({ track, liked }: { track: PlayerTrack; liked?: boolean }) {
  const account = useQqAccount()
  const openLogin = useQqLogin()
  const like = useQqSongLike(track, account.signedIn, liked)
  return <DropdownMenuItem disabled={account.isPending || (account.signedIn && !like.canToggle)}
    onClick={() => account.signedIn ? like.toggle() : openLogin()}>
    <Heart className={like.currentLiked ? "fill-current text-primary" : undefined} />{like.currentLiked ? "取消喜欢" : "喜欢歌曲"}
  </DropdownMenuItem>
}

export function useQqPlaylistTrackChanges() {
  const write = useQqWrite()
  return {
    pending: write.isPending,
    async change(tid: string, op: "add" | "del", tracks: readonly PlayerTrack[]) {
      const songs = tracks.map((track) => {
        if (!track.qqSongId) throw new Error("部分歌曲缺少 QQ 音乐曲目编号")
        return { id: track.qqSongId, type: 0 }
      })
      for (let offset = 0; offset < songs.length; offset += 100) {
        await write.mutateAsync({ path: "user/playlist/tracks", body: { tid, op, songs: songs.slice(offset, offset + 100) } })
      }
    },
  }
}

export function QqAddTracksDialog({ tracks, close }: { tracks: readonly PlayerTrack[]; close: () => void }) {
  const account = useQqAccount()
  const openLogin = useQqLogin()
  const playlists = useQqUserPlaylists(account.accountId)
  const changes = useQqPlaylistTrackChanges()
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState("")
  const items = qqEntries("playlist", playlists.data?.filter(isOwnedPlaylist))
  return <Dialog open onOpenChange={(open) => { if (!open && !changes.pending) close() }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{creating ? "新建歌单" : "添加到歌单"}</DialogTitle>
        <DialogDescription>已选择 {tracks.length} 首歌曲</DialogDescription>
      </DialogHeader>
      {account.signedIn ? creating ? <>
        <Button variant="outline" onClick={() => setCreating(false)}>返回选择歌单</Button>
        <QqPlaylistEditor onClose={() => setCreating(false)} />
      </> : <>
        <CatalogState pending={playlists.isPending} fallback={<LoadingStatus label="正在加载自建歌单" />}
          error={playlists.error} retry={playlists.refetch} empty={!items.length}>
          <PlaylistPickerList items={items} pending={changes.pending} choose={(tid) => {
            setError("")
            void changes.change(tid, "add", tracks).then(close).catch((error: unknown) => setError(error instanceof Error ? error.message : "添加失败，请重试"))
          }} />
        </CatalogState>
        {error && <p role="alert">{error}</p>}
        <DialogFooter><Button variant="outline" disabled={changes.pending} onClick={() => setCreating(true)}>
          <Plus data-icon="inline-start" />新建歌单
        </Button></DialogFooter>
      </> : account.isPending ? <LoadingStatus label="正在检查账号" /> : (
        <LoginRequired onLogin={() => { close(); openLogin() }} message="登录后即可添加到歌单" />
      )}
    </DialogContent>
  </Dialog>
}

export function QqTrackActions({ track, onPlay, liked }: { track: PlayerTrack; onPlay?: () => void; liked?: boolean }) {
  const [adding, setAdding] = useState<readonly PlayerTrack[]>([])
  return <>
    <SongActions track={track} onPlay={onPlay} onAddToPlaylist={track.qqSongId ? setAdding : undefined}
      likeAction={track.qqSongId ? <QqSongLikeMenuItem key="like" track={track} liked={liked} /> : undefined} />
    {adding.length > 0 && <QqAddTracksDialog tracks={adding} close={() => setAdding([])} />}
  </>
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
  return <>
    {query.data && <Card>
      <CardHeader className="flex flex-wrap items-baseline justify-between gap-2">
        <CardTitle><h2>存储空间</h2></CardTitle>
        <CardDescription>{field(query.data.pages[0]?.count) || entries.length} 个文件</CardDescription>
      </CardHeader>
    </Card>}
    <LibrarySongList tracks={playable} pending={query.isPending} refreshing={query.isFetching} error={query.error} retry={query.refetch} renderActions={(track, onPlay) => <QqTrackActions track={track} onPlay={onPlay} />} />
    {files.length > 0 && <Card aria-label="云盘文件">
      <CardHeader><CardTitle><h2>仅可查看的文件</h2></CardTitle></CardHeader>
      <CardContent><ul className="divide-y">{files.map((item, index) => <li key={`${field(item.fileName)}:${index}`} className="wrap-anywhere py-2">
        {field(item.fileName, record(item.song).name) || "未命名文件"}
      </li>)}</ul></CardContent>
    </Card>}
    <LoadMore more={query.hasNextPage} busy={query.isFetchingNextPage} failed={query.isFetchNextPageError} load={query.fetchNextPage} />
  </>
}

export function QqCloud() {
  return <QqLibraryAccess title={pageTitles.cloud}><CloudTracks /></QqLibraryAccess>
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
  if (!account.signedIn) return <Button variant="outline" onClick={openLogin}>
    <Heart data-icon="inline-start" />{kind === "playlist" ? "收藏歌单" : "登录后收藏"}
  </Button>
  if (status.data !== "subscribed" && status.data !== "not-subscribed") return null
  const subscribed = status.data === "subscribed"
  return <Button variant="outline" aria-pressed={subscribed} disabled={write.isPending} onClick={() => {
    write.mutate({
      path: `user/${kind}/subscribe`,
      body: { [kind === "playlist" ? "tid" : "id"]: id, subscribed: !subscribed },
    }, { onSuccess: () => cache.invalidateQueries({ queryKey }) })
  }}><Heart data-icon="inline-start" className={subscribed ? "fill-current text-primary" : undefined} />{subscribed ? "取消收藏" : `收藏${kind === "album" ? "专辑" : "歌单"}`}</Button>
}
