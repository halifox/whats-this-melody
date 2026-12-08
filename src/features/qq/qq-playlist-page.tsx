"use client"

import { useState } from "react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { CatalogState, CatalogTracks } from "@/features/catalog/catalog-content"
import { PlaylistDetailHeader, PlaylistDetailHeaderSkeleton } from "@/features/catalog/playlist-detail-header"
import { ResourceActions } from "@/features/catalog/resource-actions"
import { ResourceSongSections, ResourceTags } from "@/features/catalog/resource-header"
import { LoginRequired } from "@/features/library/library-access"
import { PlaylistManagementMenu } from "@/features/library/playlist-library-actions"
import type { PlayerTrack } from "@/features/player/player-context"
import { PageHeader } from "@/features/shell/page-header"
import { useQqAccount, useQqLogin } from "./qq-account"
import { field, qqEntry, qqRequest, qqTracks, record, rows, type QqData } from "./qq-api"
import { QqComments } from "./qq-comments"
import { isOwnedPlaylist, QqAddTracksDialog, QqPlaylistEditor, QqSongLikeMenuItem, QqSubscription, useQqUserPlaylists, useQqWrite, useQqPlaylistTrackChanges } from "./qq-library"

function playlistDate(entry: QqData) {
  const raw = field(entry.updateTime, entry.mtime, entry.createTime, entry.ctime)
  if (!raw) return undefined
  const numeric = Number(raw)
  const date = Number.isFinite(numeric) ? (numeric < 1e12 ? numeric * 1000 : numeric) : Date.parse(raw)
  return date > 0 && date <= 8.64e15 ? date : undefined
}

export function QqPlaylistPage({ id, ownedHint, title }: { id: string; ownedHint: boolean; title?: string }) {
  const account = useQqAccount()
  const openLogin = useQqLogin()
  const playlists = useQqUserPlaylists(account.accountId)
  const collectionEntry = playlists.data?.find((item) => field(item.tid, item.id) === id)
  const canEdit = account.signedIn && Boolean(collectionEntry && isOwnedPlaylist(collectionEntry))
  const owned = ownedHint || canEdit
  const publicPlaylist = useQuery({
    queryKey: ["qq", "playlist-detail", id, account.accountId], enabled: !owned, retry: false,
    queryFn: async ({ signal }) => {
      const result = await qqRequest(`getSongListDetail/${encodeURIComponent(id)}`, { disstid: id }, signal)
      return rows(record(result.response).cdlist)[0] ?? null
    },
  })
  const ownedPlaylist = useInfiniteQuery({
    queryKey: ["qq", "private", "playlist-detail", id, account.accountId],
    enabled: owned && account.signedIn, initialPageParam: 0, retry: false,
    queryFn: ({ signal, pageParam }) => qqRequest("user/playlist-detail", { tid: id, offset: pageParam, limit: 100 }, signal),
    getNextPageParam: (last, _pages, offset) => last.more === true && rows(last.songs).length
      ? offset + rows(last.songs).length : undefined,
  })
  const [adding, setAdding] = useState<readonly PlayerTrack[]>([])
  const changes = useQqPlaylistTrackChanges()
  const firstPage = ownedPlaylist.data?.pages[0]
  const entry = owned ? record(firstPage?.playlist) : publicPlaylist.data
  const info = qqEntry("playlist", { ...entry, id })
  const collectionInfo = collectionEntry && qqEntry("playlist", { ...collectionEntry, id })
  const name = info?.name || collectionInfo?.name || (owned ? title || "我的歌单" : "歌单")
  const rawTracks = owned ? ownedPlaylist.data?.pages.flatMap((page) => rows(page.songs)) : entry?.songlist
  const tracks = qqTracks(rawTracks).map((track) => ({ ...track, playlistId: id }))
  const creator = field(entry?.nickname, entry?.nick, entry?.host_nick, info?.artistName,
    owned ? field(account.data?.profile.nickname, account.data?.profile.nick, account.data?.profile.name) : undefined)
  const description = field(info?.description, collectionInfo?.description)
    .replace(/<br\s*\/?>|&lt;br\s*\/?&gt;/gi, "\n")
  const tags = entry?.tags ?? entry?.tag
  const tagNames = Array.isArray(tags) ? [...new Set(tags.map((tag) => {
    const item = record(tag)
    return field(typeof tag === "string" ? tag : undefined, item.name, item.tagName, item.tag_name)
  }).filter(Boolean))] : []
  const total = Number.parseInt(field(firstPage?.total, entry?.total_song_num, info?.trackCount, collectionInfo?.trackCount), 10)
  const visibility = field(entry?.dir_show, entry?.dirShow)
  const shareable = /^[1-9]\d*$/.test(id) && (owned ? visibility === "1" : visibility !== "2")
  const query = owned ? ownedPlaylist : publicPlaylist
  const pending = owned ? account.isPending || (account.signedIn && ownedPlaylist.isPending) : publicPlaylist.isPending
  const hasData = owned ? Boolean(firstPage) : Boolean(entry)

  async function loadAllOwnedTracks() {
    let result = ownedPlaylist
    while (result.hasNextPage) {
      const loaded = result.data?.pages.length ?? 0
      result = await ownedPlaylist.fetchNextPage({ cancelRefetch: false, throwOnError: true })
      if ((result.data?.pages.length ?? 0) <= loaded) throw new Error("歌单分页未能继续")
    }
    return qqTracks(result.data?.pages.flatMap((page) => rows(page.songs))).map((track) => ({ ...track, playlistId: id }))
  }

  function addToPlaylist(selected: readonly PlayerTrack[]) {
    if (account.signedIn) setAdding(selected)
    else openLogin()
  }

  if (owned && !account.isPending && !account.signedIn) {
    return <section className="flex min-w-0 flex-col gap-4">
      <PageHeader title={name} />
      <CatalogState error={account.error} retry={account.refetch}><LoginRequired onLogin={openLogin} /></CatalogState>
    </section>
  }

  const songList = <>
    <CatalogTracks tracks={tracks} playAllInHeader filterable onAddToPlaylist={addToPlaylist}
      onRemoveFromPlaylist={canEdit ? (selected) => changes.change(id, "del", selected) : undefined}
      songActionOptions={(track) => ({ likeAction: track.qqSongId ? <QqSongLikeMenuItem key="like" track={track} /> : undefined })} />
    {owned && ownedPlaylist.hasNextPage && <Button className="self-center" variant="outline"
      disabled={ownedPlaylist.isFetchingNextPage} onClick={() => void ownedPlaylist.fetchNextPage()}>
      {ownedPlaylist.isFetchingNextPage ? "加载中" : "加载更多"}
    </Button>}
    {owned && ownedPlaylist.isFetchNextPageError && <p role="alert">未能加载下一页，可以重试。</p>}
  </>
  const loadingSongs = <CatalogTracks loading playAllInHeader filterable />
  return <section className="flex flex-col gap-5">
    <CatalogState pending={pending} fallback={<>
      <PlaylistDetailHeaderSkeleton />
      {shareable ? <ResourceSongSections loading id={id} type={2} root="/qq/playlist">{loadingSongs}</ResourceSongSections> : loadingSongs}
    </>}
      error={hasData ? undefined : query.error} retry={query.refetch} empty={!hasData}>
      <PlaylistDetailHeader name={name} cover={info?.picUrl || collectionInfo?.picUrl || tracks[0]?.cover}
        creator={creator} updatedAt={playlistDate(entry ?? {})} description={description}
        trackCount={Number.isSafeInteger(total) && total >= 0 ? total : undefined} tracks={tracks}
        loadTracks={owned && ownedPlaylist.hasNextPage ? loadAllOwnedTracks : undefined}
        tags={tagNames.length > 0 && <ResourceTags tags={tagNames} href={() => undefined} />}
        actions={<>
          {canEdit ? <QqOwnedPlaylistActions id={id} name={name} /> : !owned && <QqSubscription kind="playlist" id={id} />}
          <ResourceActions id={id} name={name} external={shareable ? {
            url: `https://y.qq.com/n/ryqq/playlist/${id}`, label: "在 QQ 音乐打开",
          } : undefined} />
        </>} />
      {shareable ? <ResourceSongSections id={id} type={2} root="/qq/playlist" comments={<QqComments id={id} kind="playlist" />}>
        <div className="flex flex-col gap-4">{songList}</div>
      </ResourceSongSections> : songList}
    </CatalogState>
    {adding.length > 0 && <QqAddTracksDialog tracks={adding} close={() => setAdding([])} />}
  </section>
}

function QqOwnedPlaylistActions({ id, name }: { id: string; name: string }) {
  const router = useRouter()
  const write = useQqWrite()
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null)
  const close = () => setDialog(null)
  return <>
    <PlaylistManagementMenu onEdit={() => setDialog("edit")} onDelete={() => setDialog("delete")} />
    {dialog === "edit" && <Dialog open onOpenChange={(open) => { if (!open) close() }}>
      <DialogContent>
        <DialogHeader><DialogTitle>修改歌单名称</DialogTitle></DialogHeader>
        <QqPlaylistEditor playlist={{ tid: id, title: name }} onClose={close} />
      </DialogContent>
    </Dialog>}
    {dialog === "delete" && <AlertDialog open onOpenChange={(open) => { if (!open && !write.isPending) close() }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>删除歌单</AlertDialogTitle><AlertDialogDescription>确认删除「{name}」？</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={write.isPending}>取消</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={write.isPending} onClick={(event) => {
            event.preventDefault()
            write.mutate({ path: "user/playlist/delete", body: { tid: id } }, { onSuccess: () => {
              close()
              router.push("/qq/library")
            } })
          }}>删除</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>}
  </>
}
