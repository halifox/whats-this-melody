import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Children, useContext, useRef, useState, type ReactElement, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { ContextMenu } from "@base-ui/react/context-menu"
import { useSongActionPreferences } from "./song-action-preferences"
import { Album, AudioLines, Clipboard, CloudUpload, Download, Heart, Info, Link2, ListEnd, ListPlus, ListStart, MessageCircle, Ellipsis, Play, Search, ThumbsDown, Trash2, User, Video } from "lucide-react"
import Link from "next/link"
import { RemovalConfirmation } from "./removal-confirmation"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { LibraryContext, useLibrary } from "@/features/library/library-context"
import { importTrackToCloud } from "@/features/library/library-mutations"
import { DownloadTracksButton } from "@/features/song-actions/downloads"
import { usePlayer, type PlayerTrack } from "@/features/player/player-context"
import { getPreferences } from "@/features/settings/preferences"
import { catalogLink, isCatalogTrack, trackInfo, trackShareUrl } from "./song-action-data"

export type TrackCallback = (tracks: readonly PlayerTrack[]) => void | Promise<void>

export interface PlaylistActions {
  onAddToPlaylist?: TrackCallback
  onRemoveFromPlaylist?: TrackCallback
}

export interface SongActionOptions extends PlaylistActions {
  likeAction?: ReactNode
  onImportToCloud?: (track: PlayerTrack) => void | Promise<void>
  onMatchCloudTrack?: (track: PlayerTrack) => void | Promise<void>
  onDislike?: (track: PlayerTrack) => void | Promise<void>
}

function CloudImportMenuItem({ track }: { track: PlayerTrack }) {
  const { requireAccount, getActiveAccount, showNotice } = useLibrary()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: ({ cookie }: { cookie: string; accountId: string }) => importTrackToCloud(track, cookie),
    retry: false,
    onSuccess: (_, { accountId }) => {
      void queryClient.invalidateQueries({ queryKey: ["library", accountId] })
      showNotice("已导入云盘", "success")
    },
    onError: (error) => showNotice(error instanceof Error ? error.message : "操作失败，请重试", "error"),
  })

  return <DropdownMenuItem disabled={mutation.isPending} onClick={() => {
    if (!requireAccount()) return
    const account = getActiveAccount()
    if (account) mutation.mutate({ cookie: account.cookie, accountId: account.profile.id })
  }}><CloudUpload />导入至云盘</DropdownMenuItem>
}

export function SongActions({
  track, onAddToPlaylist, onRemoveFromPlaylist, onImportToCloud, onMatchCloudTrack, onDislike, likeAction,
  contextMenu = false, onPlay,
}: SongActionOptions & { track: PlayerTrack; contextMenu?: boolean; onPlay?: () => void }) {
  const player = usePlayer()
  const library = useContext(LibraryContext)
  const actions = useSongActionPreferences((state) => state.actions)
  const visible = (key: keyof typeof actions) => actions[key] !== false
  const triggerRef = useRef<HTMLElement>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [feedback, setFeedback] = useState("")
  const catalogTrack = isCatalogTrack(track)
  const qqSong = track.source === "qq"
  const song = catalogTrack && track.commentType !== 4
  const canAddToPlaylist = Boolean(onAddToPlaylist || (song && library))
  const artists = song || qqSong ? track.artists.flatMap(({ id, name }) => id ? [{ id, name }] : []) : []
  const albumId = song || qqSong ? track.album?.id : undefined
  const mvId = song || qqSong ? track.mvId : undefined
  const commentId = track.commentId ?? (song ? track.id : undefined)

  function updateFeedback(message: string, type: "success" | "error" = "success") {
    if (library) library.showNotice(message, type)
    else setFeedback(message)
  }

  async function copy(value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value)
      updateFeedback(message)
    } catch {
      updateFeedback("无法访问剪贴板，请检查浏览器权限", "error")
    }
  }

  async function run(action: () => void | Promise<void>) {
    try {
      await action()
    } catch (error) {
      updateFeedback(error instanceof Error ? error.message : "操作失败，请重试", "error")
    }
  }


  const groups = [
    [
      visible("play") && <DropdownMenuItem key="play" onClick={onPlay ?? (() => { void player.play(track) })}><Play />播放</DropdownMenuItem>,
      visible("playNext") && <DropdownMenuItem key="playNext" onClick={() => { player.playNext(track); updateFeedback("已安排为下一首") }}><ListStart />下一首播放</DropdownMenuItem>,
      visible("enqueue") && <DropdownMenuItem key="enqueue" onClick={() => { player.enqueue(track); updateFeedback("已加入播放队列") }}><ListEnd />加入播放队列</DropdownMenuItem>,
    ],
    [
      visible("like") && (likeAction ?? (song && library && <DropdownMenuItem key="like" onClick={() => { void run(() => library.toggleSongLike(track.id)) }}><Heart />{library.likedSongIds.has(track.id) ? "取消喜欢" : "喜欢歌曲"}</DropdownMenuItem>)),
      visible("addToPlaylist") && canAddToPlaylist && (
        <DropdownMenuItem key="addToPlaylist" onClick={() => {
          const origin = triggerRef.current
          void run(() => onAddToPlaylist ? onAddToPlaylist([track]) : library?.openAddToPlaylist([track], origin))
        }}><ListPlus />添加到歌单</DropdownMenuItem>
      ),
      visible("dislike") && onDislike && <DropdownMenuItem key="dislike" onClick={() => { void run(() => onDislike(track)) }}><ThumbsDown />不感兴趣</DropdownMenuItem>,
    ],
    [
      visible("artist") && artists.length === 1 && <DropdownMenuItem key="artist" render={<Link href={catalogLink(qqSong ? "/qq/artist" : "/artist/songs", { id: artists[0].id })} />}><User />查看歌手</DropdownMenuItem>,
      visible("artist") && artists.length > 1 && (
        <DropdownMenuSub key="artists">
          <DropdownMenuSubTrigger><User />查看歌手</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuGroup>
              {artists.map(({ id, name }) => <DropdownMenuItem key={id} render={<Link href={catalogLink(qqSong ? "/qq/artist" : "/artist/songs", { id })} />}>{name}</DropdownMenuItem>)}
            </DropdownMenuGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      ),
      visible("album") && albumId && <DropdownMenuItem key="album" render={<Link href={catalogLink(qqSong ? "/qq/album" : "/album", { id: albumId })} />}><Album />查看专辑</DropdownMenuItem>,
      visible("mv") && mvId && <DropdownMenuItem key="mv" render={<Link href={catalogLink(qqSong ? "/qq/mv" : "/video", { id: mvId, type: "mv" })} />}><Video />观看 MV</DropdownMenuItem>,
      visible("wiki") && song && <DropdownMenuItem key="wiki" render={<Link href={catalogLink("/song/wiki", { id: track.id })} />}><Info />音乐百科</DropdownMenuItem>,
      visible("comment") && commentId && <DropdownMenuItem key="comment" render={<Link href={catalogLink("/comment", { id: commentId, type: String(track.commentType ?? 0) })} />}><MessageCircle />查看评论</DropdownMenuItem>,
      qqSong && <DropdownMenuItem key="qq-song" render={<Link href={catalogLink("/qq/song", { id: track.id })} />}><Info />歌曲详情与评论</DropdownMenuItem>,
      visible("search") && <DropdownMenuItem key="search" render={<Link href={catalogLink(qqSong ? "/qq/search/songs" : "/search/songs", { keyword: track.title })} />}><Search />搜索同名歌曲</DropdownMenuItem>,
    ],
    [
      visible("copyTitle") && <DropdownMenuItem key="copyTitle" onClick={() => { void copy(track.title, "已复制歌曲名称") }}><Clipboard />复制歌曲名称</DropdownMenuItem>,
      visible("copyId") && <DropdownMenuItem key="copyId" onClick={() => { void copy(track.id, "已复制歌曲 ID") }}><Clipboard />复制歌曲 ID</DropdownMenuItem>,
      visible("copyInfo") && <DropdownMenuItem key="copyInfo" onClick={() => { void copy(trackInfo(track), "已复制歌曲信息") }}><Clipboard />复制歌曲信息</DropdownMenuItem>,
      visible("copyLink") && (catalogTrack || qqSong) && <DropdownMenuItem key="copyLink" onClick={() => { void copy(trackShareUrl(track, getPreferences().shareUrlFormat), "已复制分享链接") }}><Link2 />复制分享链接</DropdownMenuItem>,
      visible("download") && (catalogTrack || track.url) && <DropdownMenuItem key="download" onClick={() => setDownloadOpen(true)}><Download />下载歌曲</DropdownMenuItem>,
      visible("cloudImport") && song && !onMatchCloudTrack && (onImportToCloud
        ? <DropdownMenuItem key="cloudImport" onClick={() => { void run(() => onImportToCloud(track)) }}><CloudUpload />导入至云盘</DropdownMenuItem>
        : library?.canManageLibrary && <CloudImportMenuItem key="cloudImport" track={track} />),
      visible("cloudMatch") && onMatchCloudTrack && <DropdownMenuItem key="cloudMatch" onClick={() => { void run(() => onMatchCloudTrack(track)) }}><AudioLines />纠正云盘歌曲</DropdownMenuItem>,
    ],
    [
      visible("remove") && onRemoveFromPlaylist && <DropdownMenuItem key="remove" variant="destructive" onClick={() => setRemoveOpen(true)}><Trash2 />从当前列表移除</DropdownMenuItem>,
    ],
  ]
  if (!contextMenu && !groups.some((group) => group.some(Boolean))) return null

  const menu = <>
    <DropdownMenuGroup>
      <DropdownMenuLabel className="truncate" title={track.title}>{track.title}</DropdownMenuLabel>
    </DropdownMenuGroup>
    {groups.map((group, index) => group.some(Boolean) && (
      <DropdownMenuGroup key={index}>
        <DropdownMenuSeparator />
        {Children.toArray(group)}
      </DropdownMenuGroup>
    ))}
  </>
  const status = !library && <span className="sr-only" role="status">{feedback}</span>

  return (
    <>
      {contextMenu ? <ContextMenu.Portal>
        <ContextMenu.Positioner className="isolate z-50 outline-none">
          <ContextMenu.Popup className="max-h-(--available-height) w-56 overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none">
            {menu}
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal> : <DropdownMenu>
        <DropdownMenuTrigger render={<Button ref={(node) => { triggerRef.current = node }} variant="ghost" size="icon" />} aria-label={`${track.title} 的操作`}>
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">{menu}</DropdownMenuContent>
      </DropdownMenu>}
      {onRemoveFromPlaylist && <RemovalConfirmation open={removeOpen} onOpenChange={(open) => { setRemoveOpen(open); if (!open) requestAnimationFrame(() => triggerRef.current?.focus()) }} tracks={[track]} onRemove={onRemoveFromPlaylist} onSuccess={() => updateFeedback("已从当前列表移除 1 首歌曲")} />}
      {downloadOpen && <DownloadTracksButton tracks={[track]} open={downloadOpen} onOpenChange={setDownloadOpen} hideTrigger />}
      {contextMenu ? (typeof document !== "undefined" && feedback && status && createPortal(status, document.body)) : status}
    </>
  )
}


export function SongContextMenu({ trigger, children }: { trigger: ReactElement; children: ReactNode }) {
  return <ContextMenu.Root>
    <ContextMenu.Trigger render={trigger} onKeyDown={(event) => {
      if (event.defaultPrevented || (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10"))) return
      event.preventDefault()
      const rect = (event.target as HTMLElement).getBoundingClientRect()
      event.currentTarget.dispatchEvent(new MouseEvent("contextmenu", {
        bubbles: true, cancelable: true, clientX: rect.left + rect.width / 2, clientY: rect.bottom,
      }))
    }} />
    {children}
  </ContextMenu.Root>
}
