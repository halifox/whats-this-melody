import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useContext, useRef, useState } from "react"
import { Album, AudioLines, Clipboard, CloudUpload, Download, Heart, Info, Link2, ListEnd, ListPlus, ListStart, MessageCircle, MoreHorizontal, Play, Search, ThumbsDown, Trash2, User, Video } from "lucide-react"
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
import { DownloadTracksButton } from "@/features/now-playing/downloads"
import { usePlayer, type PlayerTrack } from "@/features/player/player-context"
import { getPreferences } from "@/features/settings/preferences"
import { catalogLink, isCatalogTrack, trackInfo, trackShareUrl } from "./song-action-data"

export type TrackCallback = (tracks: readonly PlayerTrack[]) => void | Promise<void>

export interface PlaylistActions {
  onAddToPlaylist?: TrackCallback
  onRemoveFromPlaylist?: TrackCallback
}

interface SongActionsProps extends PlaylistActions {
  track: PlayerTrack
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
  track, onAddToPlaylist, onRemoveFromPlaylist, onImportToCloud, onMatchCloudTrack, onDislike,
}: SongActionsProps) {
  const player = usePlayer()
  const library = useContext(LibraryContext)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [feedback, setFeedback] = useState("")
  const catalogTrack = isCatalogTrack(track)
  const song = catalogTrack && track.commentType !== 4
  const addToPlaylist = onAddToPlaylist ?? (song ? library?.openAddToPlaylist : undefined)
  const artists = song ? track.artists.flatMap(({ id, name }) => id ? [{ id, name }] : []) : []
  const albumId = song ? track.album?.id : undefined
  const mvId = song && "mvId" in track && typeof track.mvId === "string" ? track.mvId : undefined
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


  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button ref={triggerRef} variant="ghost" size="icon-sm" />} aria-label={`${track.title} 的操作`}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate" title={track.title}>{track.title}</DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => { void player.play(track) }}><Play />播放</DropdownMenuItem>
            <DropdownMenuItem onClick={() => { player.playNext(track); updateFeedback("已安排为下一首") }}><ListStart />下一首播放</DropdownMenuItem>
            <DropdownMenuItem onClick={() => { player.enqueue(track); updateFeedback("已加入播放队列") }}><ListEnd />加入播放队列</DropdownMenuItem>
          </DropdownMenuGroup>
          {((song && library) || addToPlaylist || onRemoveFromPlaylist || onDislike) && <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {song && library && <DropdownMenuItem onClick={() => { void run(() => library.toggleSongLike(track.id)) }}><Heart />{library.likedSongIds.has(track.id) ? "取消喜欢" : "喜欢歌曲"}</DropdownMenuItem>}
              {addToPlaylist && <DropdownMenuItem onClick={() => { void run(() => addToPlaylist([track])) }}><ListPlus />添加到歌单</DropdownMenuItem>}
              {onRemoveFromPlaylist && <DropdownMenuItem variant="destructive" onClick={() => setRemoveOpen(true)}><Trash2 />从当前列表移除</DropdownMenuItem>}
              {onDislike && <DropdownMenuItem onClick={() => { void run(() => onDislike(track)) }}><ThumbsDown />不感兴趣</DropdownMenuItem>}
            </DropdownMenuGroup>
          </>}
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            {artists.length === 1 && <DropdownMenuItem render={<Link href={catalogLink("/artist/songs", { id: artists[0].id })} />}><User />查看歌手</DropdownMenuItem>}
            {artists.length > 1 && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger><User />查看歌手</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuGroup>
                    {artists.map(({ id, name }) => <DropdownMenuItem key={id} render={<Link href={catalogLink("/artist/songs", { id })} />}>{name}</DropdownMenuItem>)}
                  </DropdownMenuGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            {albumId && <DropdownMenuItem render={<Link href={catalogLink("/album", { id: albumId })} />}><Album />查看专辑</DropdownMenuItem>}
            {mvId && <DropdownMenuItem render={<Link href={catalogLink("/video", { id: mvId, type: "mv" })} />}><Video />观看 MV</DropdownMenuItem>}
            {song && <DropdownMenuItem render={<Link href={catalogLink("/song/wiki", { id: track.id })} />}><Info />音乐百科</DropdownMenuItem>}
            {commentId && <DropdownMenuItem render={<Link href={catalogLink("/comment", { id: commentId, type: String(track.commentType ?? 0) })} />}><MessageCircle />查看评论</DropdownMenuItem>}
            <DropdownMenuItem render={<Link href={catalogLink("/search/songs", { keyword: track.title })} />}><Search />搜索同名歌曲</DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => { void copy(trackInfo(track), "已复制歌曲信息") }}><Clipboard />复制歌曲信息</DropdownMenuItem>
            {catalogTrack && <DropdownMenuItem onClick={() => { void copy(trackShareUrl(track, getPreferences().shareUrlFormat), "已复制分享链接") }}><Link2 />复制分享链接</DropdownMenuItem>}
            {(catalogTrack || track.url) && <DropdownMenuItem onClick={() => setDownloadOpen(true)}><Download />下载歌曲</DropdownMenuItem>}
            {song && !onMatchCloudTrack && (onImportToCloud
              ? <DropdownMenuItem onClick={() => { void run(() => onImportToCloud(track)) }}><CloudUpload />导入至云盘</DropdownMenuItem>
              : library?.canManageLibrary && <CloudImportMenuItem track={track} />)}
            {onMatchCloudTrack && <DropdownMenuItem onClick={() => { void run(() => onMatchCloudTrack(track)) }}><AudioLines />纠正云盘歌曲</DropdownMenuItem>}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {onRemoveFromPlaylist && <RemovalConfirmation open={removeOpen} onOpenChange={(open) => { setRemoveOpen(open); if (!open) requestAnimationFrame(() => triggerRef.current?.focus()) }} tracks={[track]} onRemove={onRemoveFromPlaylist} onSuccess={() => updateFeedback("已从当前列表移除 1 首歌曲")} />}
      {downloadOpen && <DownloadTracksButton tracks={[track]} open={downloadOpen} onOpenChange={setDownloadOpen} hideTrigger />}
      {!library && <span className="sr-only" role="status">{feedback}</span>}
    </>
  )
}
