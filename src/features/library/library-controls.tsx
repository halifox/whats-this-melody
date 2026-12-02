import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronDown, CloudUpload, Ellipsis, Heart, ListPlus, Pencil, Plus, Trash2, UserRound } from "lucide-react"
import type { PlayerTrack } from "@/features/player/engine/player"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { libraryLabels, libraryRequest, useLibraryCollection, type LibraryKind } from "./library-queries"
import { changePlaylistTracks, importTrackToCloud } from "./library-mutations"
import { useLibrary } from "./library-context"
import { PlaylistForm } from "./playlist-dialogs"

export function AccountControl() {
  const { profile, mode, accounts, isRestoring, openLogin, logout, switchAccount, removeAccount, showNotice } = useLibrary()
  const [confirm, setConfirm] = useState(false)
  if (!profile && !accounts.length) return <Button variant="ghost" onClick={() => openLogin()} disabled={isRestoring}><UserRound />{isRestoring ? "正在恢复账号…" : "登录"}</Button>
  if (!profile) return <DropdownMenu>
    <DropdownMenuTrigger render={<Button variant="ghost" disabled={isRestoring} />}><UserRound />登录<ChevronDown /></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56">
      <DropdownMenuItem onClick={() => openLogin()}>使用新账号登录</DropdownMenuItem>
      <DropdownMenuSeparator />
      {accounts.map((account) => <div key={account.profile.id} className="flex items-center">
        <DropdownMenuItem className="min-w-0 flex-1" onClick={() => void switchAccount(account)}><span className="truncate">{account.profile.name}</span></DropdownMenuItem>
        <Button size="icon-xs" variant="ghost" type="button" aria-label={`移除账号 ${account.profile.name}`} onClick={(event) => { event.stopPropagation(); removeAccount(account.profile.id) }}><Trash2 /></Button>
      </div>)}
    </DropdownMenuContent>
  </DropdownMenu>

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" className="max-w-48" aria-label="账号菜单" />}>
          {profile.avatar
            ? <img src={profile.avatar} alt="" className="size-6 rounded-full object-cover" />
            : <UserRound />}
          <span className="hidden truncate sm:inline">{profile.name}</span><ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <div className="p-2">
            <p className="break-words font-medium">{profile.name}</p>
            <p className="text-xs text-muted-foreground">UID {profile.id}</p>
            {profile.level != null && <Badge variant="secondary">Lv. {profile.level}</Badge>}
            {mode === "uid" && <p className="mt-2 text-xs text-muted-foreground">UID 登录，可浏览公开歌单</p>}
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<Link to="/like/playlists" />}>我的歌单</DropdownMenuItem>
          {mode !== "uid" && <>
            <DropdownMenuItem render={<Link to="/like-songs" />}>我喜欢的音乐</DropdownMenuItem>
            <DropdownMenuItem render={<Link to="/like/albums" />}>收藏的专辑</DropdownMenuItem>
            <DropdownMenuItem render={<Link to="/like/artists" />}>收藏的歌手</DropdownMenuItem>
            <DropdownMenuSeparator />
            {accounts.filter((account) => account.profile.id !== profile.id).map((account) => <div key={account.profile.id} className="flex items-center">
              <DropdownMenuItem className="min-w-0 flex-1" onClick={() => void switchAccount(account)}>
                {account.profile.avatar && <img src={account.profile.avatar} alt="" className="size-5 rounded-full" />}
                <span className="truncate">{account.profile.name}</span>
              </DropdownMenuItem>
              <Button size="icon-xs" variant="ghost" type="button" aria-label={`移除账号 ${account.profile.name}`} onClick={(event) => { event.stopPropagation(); removeAccount(account.profile.id) }}><Trash2 /></Button>
            </div>)}
            <DropdownMenuItem onClick={() => { if (accounts.length < 3) openLogin(true); else showNotice("最多只能保留 3 个账号") }}><Plus />添加账号</DropdownMenuItem>
            <DropdownMenuSeparator />
          </>}
          <DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}>退出登录</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {confirm && <Dialog open onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader><DialogTitle>退出登录</DialogTitle><DialogDescription>确认退出当前账号？</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>取消</Button>
            <Button variant="destructive" onClick={() => { setConfirm(false); void logout() }}>退出登录</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>}
    </>
  )
}

export function CreatePlaylistButton({ compact }: { compact?: boolean }) {
  const { requireAccount } = useLibrary()
  const [open, setOpen] = useState(false)
  return <>
    <Button variant="outline" size={compact ? "icon-sm" : "default"} aria-label="新建歌单" onClick={() => { if (requireAccount()) setOpen(true) }}><Plus />{!compact && "新建歌单"}</Button>
    {open && <Dialog open onOpenChange={setOpen}><DialogContent><PlaylistForm close={() => setOpen(false)} /></DialogContent></Dialog>}
  </>
}

const subscriptionPaths: Record<LibraryKind, string> = {
  playlists: "/playlist/subscribe", albums: "/album/sub", artists: "/artist/sub", videos: "/mv/sub", radios: "/dj/sub",
}

export function LibraryResourceAction({ kind, id, subscribed, compact }: {
  kind: LibraryKind; id: string | number; subscribed?: boolean; compact?: boolean
}) {
  const { profile, requireAccount, showNotice } = useLibrary()
  const collection = useLibraryCollection(kind)
  const queryClient = useQueryClient()
  const [pending, setPending] = useState(false)
  const marked = collection.data?.some((entry) => entry.id === String(id)) ?? subscribed ?? false
  const verb = kind === "radios" ? "订阅" : "收藏"
  const label = (marked ? "取消" : "") + verb + libraryLabels[kind]

  async function toggle() {
    if (!requireAccount() || pending) return
    setPending(true)
    try {
      await libraryRequest(subscriptionPaths[kind], {
        t: marked ? (kind === "radios" ? 0 : 2) : 1, ...kind === "radios" ? { rid: id } : kind === "videos" ? { mvid: id } : { id },
      })
      await queryClient.invalidateQueries({ queryKey: ["library", profile?.id] })
      showNotice(marked ? "已取消" + verb : "已" + verb)
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "更新收藏状态失败")
    } finally {
      setPending(false)
    }
  }

  return <Button variant={compact ? "ghost" : "outline"} size={compact ? "icon-sm" : "default"} title={label} aria-label={label} aria-pressed={marked} disabled={pending} onClick={() => void toggle()}>
    <Heart className={marked ? "fill-current text-primary" : ""} />{!compact && label}
  </Button>
}

export function PlaylistLibraryActions({ playlistId, ownerId, subscribed, name, description, tags, privacy }: {
  playlistId: string | number; ownerId?: string | number; subscribed?: boolean; name?: string; description?: string; tags?: string[]; privacy?: number
}) {
  const id = String(playlistId)
  const { canManageLibrary, profile, showNotice } = useLibrary()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null)
  const [pending, setPending] = useState(false)
  const collection = useLibraryCollection("playlists")
  const item = collection.data?.find((entry) => entry.id === id)
  const own = canManageLibrary && (item?.ownerId ?? (ownerId == null ? undefined : String(ownerId))) === profile?.id
  const liked = item?.specialType === 5 || id === collection.data?.[0]?.id
  if (!own) return <LibraryResourceAction kind="playlists" id={id} subscribed={subscribed} />

  async function remove() {
    setPending(true)
    try {
      await libraryRequest("/playlist/delete", { id })
      await queryClient.invalidateQueries({ queryKey: ["library", profile?.id] })
      setDialog(null)
      showNotice("已删除歌单")
      navigate("/like/playlists")
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "删除歌单失败")
    } finally {
      setPending(false)
    }
  }

  return <>
    <Button variant="outline" onClick={() => setDialog("edit")}><Pencil />编辑歌单</Button>
    {!liked && <Button variant="outline" onClick={() => setDialog("delete")}><Trash2 />删除歌单</Button>}
    {dialog && <Dialog open onOpenChange={(open) => { if (!open) setDialog(null) }}><DialogContent>
      {dialog === "edit" ? <PlaylistForm playlist={{ id, name: name ?? item?.name, description: description ?? item?.description, tags: tags ?? item?.tags, privacy: privacy ?? item?.privacy, nameLocked: liked }} close={() => setDialog(null)} />
        : <>
          <DialogHeader><DialogTitle>删除歌单</DialogTitle><DialogDescription>确认删除「{name ?? item?.name}」？</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>取消</Button>
            <Button variant="destructive" disabled={pending} onClick={() => void remove()}>删除</Button>
          </DialogFooter>
        </>}
    </DialogContent></Dialog>}
  </>
}

export function SongLibraryActions({ track, playlistId, removable }: {
  track: PlayerTrack; playlistId?: string | number; removable?: boolean
}) {
  const { likedSongIds, toggleSongLike, openAddToPlaylist, requireAccount, profile, showNotice } = useLibrary()
  const queryClient = useQueryClient()
  const [confirm, setConfirm] = useState(false)
  const [pending, setPending] = useState(false)
  if (track.source !== "netease") return null
  const liked = likedSongIds.has(track.id)

  async function mutate(action: "cloud" | "delete") {
    if (pending || !requireAccount()) return
    setPending(true)
    try {
      if (action === "cloud") {
        await importTrackToCloud(track)
        showNotice("已导入云盘")
      } else if (playlistId) {
        await changePlaylistTracks(String(playlistId), [track], "del")
        await queryClient.invalidateQueries({ queryKey: ["playlist", String(playlistId)] })
        setConfirm(false)
        showNotice("已从歌单移除")
      }
      await queryClient.invalidateQueries({ queryKey: ["library", profile?.id] })
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "操作失败")
    } finally {
      setPending(false)
    }
  }

  return <span className="inline-flex items-center gap-1">
    <Button variant="ghost" size="icon-sm" title={liked ? "取消喜欢" : "喜欢"} aria-label={liked ? "取消喜欢" : "喜欢"} aria-pressed={liked}
      onClick={(event) => { event.stopPropagation(); void toggleSongLike(track.id) }}>
      <Heart className={liked ? "fill-current text-primary" : ""} />
    </Button>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="歌曲操作" onClick={(event) => event.stopPropagation()} />}><Ellipsis /></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={(event) => { event.stopPropagation(); openAddToPlaylist([track]) }}><ListPlus />添加到歌单</DropdownMenuItem>
        <DropdownMenuItem disabled={pending} onClick={(event) => { event.stopPropagation(); void mutate("cloud") }}><CloudUpload />导入云盘</DropdownMenuItem>
        {removable && playlistId != null && <DropdownMenuItem variant="destructive" onClick={(event) => { event.stopPropagation(); setConfirm(true) }}><Trash2 />从歌单移除</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
    {confirm && <Dialog open onOpenChange={setConfirm}>
      <DialogContent onClick={(event) => event.stopPropagation()}>
        <DialogHeader><DialogTitle>从歌单移除</DialogTitle><DialogDescription>确认移除「{track.title}」？</DialogDescription></DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setConfirm(false)}>取消</Button>
          <Button variant="destructive" disabled={pending} onClick={() => void mutate("delete")}>移除</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>}
  </span>
}
