"use client"

import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { Heart, Ellipsis, Pencil, Plus, Trash2 } from "lucide-react"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Spinner } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { libraryLabels, useLibraryCollection, type LibraryKind } from "./library-queries"
import { useLibrary } from "./library-context"
import { PlaylistForm } from "./playlist-dialogs"

export function CreatePlaylistButton({ compact }: { compact?: boolean }) {
  const { requireAccount } = useLibrary()
  const [open, setOpen] = useState(false)
  return <>
    <Button variant="outline" size={compact ? "icon-sm" : "default"} aria-label="新建歌单" onClick={() => { if (requireAccount()) setOpen(true) }}><Plus data-icon={compact ? undefined : "inline-start"} />{!compact && "新建歌单"}</Button>
    {open && <Dialog open onOpenChange={setOpen}><DialogContent><PlaylistForm close={() => setOpen(false)} /></DialogContent></Dialog>}
  </>
}

export function PlaylistManagementMenu({ onEdit, onDelete }: { onEdit: () => void; onDelete?: () => void }) {
  return <DropdownMenu>
    <DropdownMenuTrigger render={<Button variant="outline" />}><Ellipsis data-icon="inline-start" />管理歌单</DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuGroup><DropdownMenuItem onClick={onEdit}><Pencil />编辑歌单</DropdownMenuItem></DropdownMenuGroup>
      {onDelete && <>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem variant="destructive" onClick={onDelete}><Trash2 />删除歌单</DropdownMenuItem>
        </DropdownMenuGroup>
      </>}
    </DropdownMenuContent>
  </DropdownMenu>
}

const subscriptionPaths: Record<LibraryKind, string> = {
  playlists: "/playlist/subscribe", albums: "/album/sub", artists: "/artist/sub", videos: "/mv/sub", radios: "/dj/sub",
}

export function LibraryResourceAction({ kind, id, subscribed, compact }: {
  kind: LibraryKind; id: string | number; subscribed?: boolean; compact?: boolean
}) {
  const { profile, requireAccount, getActiveAccount, showNotice } = useLibrary()
  const collection = useLibraryCollection(kind)
  const queryClient = useQueryClient()
  const [pending, setPending] = useState(false)
  const marked = collection.data?.some((entry) => entry.id === String(id)) ?? subscribed ?? false
  const verb = kind === "radios" ? "订阅" : "收藏"
  const label = (marked ? "取消" : "") + verb + libraryLabels[kind]

  async function toggle() {
    if (!requireAccount() || pending) return
    const account = getActiveAccount()
    if (!account) return
    setPending(true)
    try {
      await axios.get(subscriptionPaths[kind], {
        params: {
          cookie: account.cookie, t: marked ? (kind === "radios" ? 0 : 2) : 1,
          ...kind === "radios" ? { rid: id } : kind === "videos" ? { mvid: id } : { id },
          timestamp: Date.now(),
        },
        netease: { checkCode: "library" },
      })
      await queryClient.invalidateQueries({ queryKey: ["library", profile?.id] })
      showNotice(marked ? "已取消" + verb : "已" + verb, "success")
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "更新收藏状态失败", "error")
    } finally {
      setPending(false)
    }
  }

  return <Button variant={compact ? "ghost" : "outline"} size={compact ? "icon-sm" : "default"} title={label} aria-label={label} aria-pressed={marked} disabled={pending} onClick={() => void toggle()}>
    {pending ? <Spinner data-icon={compact ? undefined : "inline-start"} /> : <Heart data-icon={compact ? undefined : "inline-start"} className={marked ? "fill-current text-primary" : undefined} />}{!compact && label}
  </Button>
}

export function PlaylistLibraryActions({ playlistId, ownerId, subscribed, name, description, tags, privacy }: {
  playlistId: string | number; ownerId?: string | number; subscribed?: boolean; name?: string; description?: string; tags?: string[]; privacy?: number
}) {
  const id = String(playlistId)
  const { canManageLibrary, profile, getActiveAccount, showNotice } = useLibrary()
  const queryClient = useQueryClient()
  const router = useRouter()
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null)
  const [pending, setPending] = useState(false)
  const collection = useLibraryCollection("playlists")
  const item = collection.data?.find((entry) => entry.id === id)
  const own = canManageLibrary && (item?.ownerId ?? (ownerId == null ? undefined : String(ownerId))) === profile?.id
  const liked = item?.specialType === 5
  if (!own) return <LibraryResourceAction kind="playlists" id={id} subscribed={subscribed} />

  async function remove() {
    const account = getActiveAccount()
    if (!account || pending) return
    setPending(true)
    try {
      await axios.get("/playlist/delete", {
        params: { id, cookie: account.cookie, timestamp: Date.now() }, netease: { checkCode: "library" },
      })
      await queryClient.invalidateQueries({ queryKey: ["library", profile?.id] })
      setDialog(null)
      showNotice("已删除歌单", "success")
      router.push("/wyy/like/playlists")
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "删除歌单失败", "error")
    } finally {
      setPending(false)
    }
  }

  return <>
    <PlaylistManagementMenu onEdit={() => setDialog("edit")} onDelete={liked ? undefined : () => setDialog("delete")} />
    {dialog === "edit" && <Dialog open onOpenChange={(open) => { if (!open) setDialog(null) }}>
      <DialogContent>
        <PlaylistForm playlist={{ id, name: name ?? item?.name, description: description ?? item?.description, tags: tags ?? item?.tags, privacy: privacy ?? item?.privacy, nameLocked: liked }} close={() => setDialog(null)} />
      </DialogContent>
    </Dialog>}
    {dialog === "delete" && <AlertDialog open onOpenChange={(open) => { if (!open) setDialog(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>删除歌单</AlertDialogTitle><AlertDialogDescription>确认删除「{name ?? item?.name}」？</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={pending} onClick={() => void remove()}>
            {pending && <Spinner data-icon="inline-start" />}删除
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>}
  </>
}
