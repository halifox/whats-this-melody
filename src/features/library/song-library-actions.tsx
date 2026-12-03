"use client"

import type { PlayerTrack } from "@/features/player/engine/player"
import { useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CloudUpload, Ellipsis, Heart, ListPlus, Trash2 } from "lucide-react"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Spinner } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { changePlaylistTracks, importTrackToCloud } from "./library-mutations"
import { useLibrary } from "./library-context"

export function SongLibraryActions({ track, playlistId, removable, showLike = true, showAddToPlaylist = true }: {
  track: PlayerTrack; playlistId?: string | number; removable?: boolean; showLike?: boolean; showAddToPlaylist?: boolean
}) {
  const { likedSongIds, toggleSongLike, openAddToPlaylist, requireAccount, getActiveAccount, showNotice } = useLibrary()
  const menuTrigger = useRef<HTMLButtonElement>(null)
  const queryClient = useQueryClient()
  const [confirm, setConfirm] = useState(false)
  const [pending, setPending] = useState(false)
  const cloudImport = useMutation({
    mutationFn: (cookie: string) => importTrackToCloud(track, cookie),
    retry: false,
  })
  if (track.source !== "netease") return null
  const liked = likedSongIds.has(track.id)

  async function mutate(action: "cloud" | "delete") {
    if (pending || !requireAccount()) return
    const account = getActiveAccount()
    if (!account) return
    setPending(true)
    try {
      if (action === "cloud") {
        await cloudImport.mutateAsync(account.cookie)
        showNotice("已导入云盘", "success")
      } else if (playlistId) {
        await changePlaylistTracks(String(playlistId), [track], "del", account.cookie)
        await queryClient.invalidateQueries({ queryKey: ["playlist", String(playlistId)] })
        setConfirm(false)
        showNotice("已从歌单移除", "success")
      }
      await queryClient.invalidateQueries({ queryKey: ["library", account.profile.id] })
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "操作失败", "error")
    } finally {
      setPending(false)
    }
  }

  return <span className="inline-flex items-center gap-1">
    {showLike && <Button variant="ghost" size="icon-sm" title={liked ? "取消喜欢" : "喜欢"} aria-label={liked ? "取消喜欢" : "喜欢"} aria-pressed={liked}
      onClick={(event) => { event.stopPropagation(); void toggleSongLike(track.id) }}>
      <Heart className={liked ? "fill-current text-primary" : ""} />
    </Button>}
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" ref={menuTrigger} aria-label="歌曲操作" onClick={(event) => event.stopPropagation()} />}><Ellipsis /></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          {showAddToPlaylist && <DropdownMenuItem onClick={(event) => { event.stopPropagation(); openAddToPlaylist([track], menuTrigger.current) }}><ListPlus />添加到歌单</DropdownMenuItem>}
          <DropdownMenuItem disabled={pending} onClick={(event) => { event.stopPropagation(); void mutate("cloud") }}><CloudUpload />导入云盘</DropdownMenuItem>
        </DropdownMenuGroup>
        {removable && playlistId != null && <>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem variant="destructive" onClick={(event) => { event.stopPropagation(); setConfirm(true) }}><Trash2 />从歌单移除</DropdownMenuItem>
          </DropdownMenuGroup>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
    {confirm && <AlertDialog open onOpenChange={setConfirm}>
      <AlertDialogContent onClick={(event) => event.stopPropagation()}>
        <AlertDialogHeader><AlertDialogTitle>从歌单移除</AlertDialogTitle><AlertDialogDescription>确认移除「{track.title}」？</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={pending} onClick={() => void mutate("delete")}>
            {pending && <Spinner data-icon="inline-start" />}移除
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>}
  </span>
}
