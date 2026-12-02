import { neteaseAxios as axios } from "@/lib/browser-http"
import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Album, ChevronDown, CloudUpload, Ellipsis, Heart, ListMusic, ListPlus, LogOut, Mic2, Pencil, Plus, Trash2, UserRound } from "lucide-react"
import type { PlayerTrack } from "@/features/player/engine/player"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Spinner } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { libraryLabels, useLibraryCollection, type LibraryKind } from "./library-queries"
import { changePlaylistTracks, importTrackToCloud } from "./library-mutations"
import { useLibrary } from "./library-context"
import { PlaylistForm } from "./playlist-dialogs"

function SavedAccountMenu({ currentId }: { currentId?: string }) {
  const { accounts, switchAccount, removeAccount } = useLibrary()
  const choices = accounts.filter(({ profile }) => profile.id !== currentId)
  return choices.length > 0 && <DropdownMenuGroup>
    {choices.map((account) => <DropdownMenuSub key={account.profile.id}>
      <DropdownMenuSubTrigger>
        <Avatar size="sm">
          <AvatarImage src={account.profile.avatar} alt="" />
          <AvatarFallback>{Array.from(account.profile.name)[0]}</AvatarFallback>
        </Avatar>
        <span className="truncate">{account.profile.name}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => void switchAccount(account)}>切换到此账号</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => removeAccount(account.profile.id)}><Trash2 />移除此账号</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>)}
  </DropdownMenuGroup>
}

export function AccountControl() {
  const { profile, mode, accounts, isRestoring, openLogin, logout, showNotice } = useLibrary()
  const [confirm, setConfirm] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const profileQuery = useQuery({
    queryKey: ["library", profile?.id, mode, "profile-detail"],
    queryFn: ({ signal }) => axios.get<{ code: number; level?: number }>("/user/detail", {
      params: { uid: profile?.id, timestamp: Date.now() },
      signal, netease: { noCookie: mode === "uid", checkCode: "library" },
    }).then(({ data }) => data),
    enabled: menuOpen && Boolean(profile) && !isRestoring, staleTime: 300_000,
  })
  const subscriptions = useQuery({
    queryKey: ["library", profile?.id, mode, "profile-counts"],
    queryFn: ({ signal }) => axios.get<{
      code: number; createdPlaylistCount?: number; subPlaylistCount?: number; albumCount?: number; artistCount?: number
    }>("/user/subcount", {
      params: { timestamp: Date.now() }, signal, netease: { checkCode: "library" },
    }).then(({ data }) => data),
    enabled: menuOpen && Boolean(profile) && mode !== "uid" && !isRestoring, staleTime: 60_000,
  })
  const count = subscriptions.data
  const level = profileQuery.data?.level ?? profile?.level
  const playlistCount = count?.createdPlaylistCount === undefined && count?.subPlaylistCount === undefined
    ? undefined : (count.createdPlaylistCount ?? 0) + (count.subPlaylistCount ?? 0)
  if (!profile && !accounts.length) return <Button variant="outline" onClick={() => openLogin()} disabled={isRestoring}>
    {isRestoring ? <Spinner data-icon="inline-start" /> : <UserRound data-icon="inline-start" />}
    {isRestoring ? "正在恢复账号…" : "登录"}
  </Button>
  if (!profile) return <DropdownMenu>
    <DropdownMenuTrigger render={<Button variant="outline" disabled={isRestoring} />}><UserRound data-icon="inline-start" />登录<ChevronDown data-icon="inline-end" /></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56">
      <DropdownMenuGroup>
        <DropdownMenuItem onClick={() => openLogin()}><Plus />使用新账号登录</DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <SavedAccountMenu />
    </DropdownMenuContent>
  </DropdownMenu>

  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger render={<Button variant="outline" className="max-w-48" aria-label="账号菜单" />}>
          <Avatar size="sm">
            <AvatarImage src={profile.avatar} alt="" />
            <AvatarFallback>{Array.from(profile.name)[0]}</AvatarFallback>
          </Avatar>
          <span className="hidden truncate sm:inline">{profile.name}</span>
          <ChevronDown data-icon="inline-end" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex flex-col gap-1">
              <span className="truncate">{profile.name}</span>
              <span className="text-muted-foreground">UID {profile.id}</span>
              {(level != null || !!profile.vipType) && <span className="flex flex-wrap gap-1">
                {level != null && <Badge variant="secondary">Lv. {level}</Badge>}
                {!!profile.vipType && <Badge variant="outline">VIP</Badge>}
              </span>}
              {mode === "uid" && <span className="text-muted-foreground">UID 登录，可浏览公开歌单</span>}
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem render={<Link href="/like/playlists" />}>
              <ListMusic />我的歌单{playlistCount != null && <span className="ml-auto text-muted-foreground">{playlistCount}</span>}
            </DropdownMenuItem>
            {mode !== "uid" && <>
              <DropdownMenuItem render={<Link href="/like-songs" />}><Heart />我喜欢的音乐</DropdownMenuItem>
              <DropdownMenuItem render={<Link href="/like/albums" />}>
                <Album />收藏的专辑{count?.albumCount != null && <span className="ml-auto text-muted-foreground">{count.albumCount}</span>}
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link href="/like/artists" />}>
                <Mic2 />收藏的歌手{count?.artistCount != null && <span className="ml-auto text-muted-foreground">{count.artistCount}</span>}
              </DropdownMenuItem>
            </>}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {mode !== "uid" && <SavedAccountMenu currentId={profile.id} />}
          <DropdownMenuGroup>
            {mode !== "uid" && <DropdownMenuItem onClick={() => {
              if (accounts.length < 3) openLogin(true)
              else showNotice("最多只能保留 3 个账号")
            }}><Plus />添加账号</DropdownMenuItem>}
            <DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}><LogOut />退出登录</DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {confirm && <AlertDialog open onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>退出登录</AlertDialogTitle><AlertDialogDescription>确认退出当前账号？</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => { setConfirm(false); void logout() }}>退出登录</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>}
    </>
  )
}

export function CreatePlaylistButton({ compact }: { compact?: boolean }) {
  const { requireAccount } = useLibrary()
  const [open, setOpen] = useState(false)
  return <>
    <Button variant="outline" size={compact ? "icon-sm" : "default"} aria-label="新建歌单" onClick={() => { if (requireAccount()) setOpen(true) }}><Plus data-icon={compact ? undefined : "inline-start"} />{!compact && "新建歌单"}</Button>
    {open && <Dialog open onOpenChange={setOpen}><DialogContent><PlaylistForm close={() => setOpen(false)} /></DialogContent></Dialog>}
  </>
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
      showNotice(marked ? "已取消" + verb : "已" + verb)
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "更新收藏状态失败")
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
  const liked = item?.specialType === 5 || id === collection.data?.[0]?.id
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
      showNotice("已删除歌单")
      router.push("/like/playlists")
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "删除歌单失败")
    } finally {
      setPending(false)
    }
  }

  return <>
    <Button variant="outline" onClick={() => setDialog("edit")}><Pencil data-icon="inline-start" />编辑歌单</Button>
    {!liked && <Button variant="outline" onClick={() => setDialog("delete")}><Trash2 data-icon="inline-start" />删除歌单</Button>}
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

export function SongLibraryActions({ track, playlistId, removable }: {
  track: PlayerTrack; playlistId?: string | number; removable?: boolean
}) {
  const { likedSongIds, toggleSongLike, openAddToPlaylist, requireAccount, getActiveAccount, showNotice } = useLibrary()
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
        showNotice("已导入云盘")
      } else if (playlistId) {
        await changePlaylistTracks(String(playlistId), [track], "del", account.cookie)
        await queryClient.invalidateQueries({ queryKey: ["playlist", String(playlistId)] })
        setConfirm(false)
        showNotice("已从歌单移除")
      }
      await queryClient.invalidateQueries({ queryKey: ["library", account.profile.id] })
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
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={(event) => { event.stopPropagation(); openAddToPlaylist([track]) }}><ListPlus />添加到歌单</DropdownMenuItem>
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
