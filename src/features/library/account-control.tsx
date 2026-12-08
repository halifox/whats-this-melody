"use client"

import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { Album, ChevronDown, EllipsisVertical, Heart, ListMusic, LogOut, Mic2, Plus, Trash2, UserRound } from "lucide-react"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Spinner } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { SidebarMenuButton } from "@/components/ui/sidebar"
import { Badge } from "@/components/ui/badge"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useLibrary } from "./library-context"
import { useIsMobile } from "@/hooks/use-mobile"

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

export function AccountControl({ sidebar = false, onNavigate }: { sidebar?: boolean; onNavigate?: () => void }) {
  const { profile, mode, accounts, isRestoring, openLogin, logout, showNotice } = useLibrary()
  const isMobile = useIsMobile()
  const menuSide = sidebar ? (isMobile ? "top" : "right") : "bottom"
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
  const loginLabel = isRestoring ? "正在恢复账号…" : "登录"
  const trigger = sidebar
    ? <SidebarMenuButton size={profile ? "lg" : "default"} className="group-data-[collapsible=icon]:justify-center" aria-label={profile ? "账号菜单" : loginLabel} tooltip={profile ? profile.name : loginLabel} />
    : <Button variant="outline" className="max-w-48" aria-label={profile ? "账号菜单" : loginLabel} />
  if (!profile && !accounts.length) return <AccountLoginButton sidebar={sidebar} isRestoring={isRestoring}
    onClick={() => { onNavigate?.(); openLogin() }} />
  if (!profile) return <DropdownMenu>
    <DropdownMenuTrigger render={trigger} disabled={isRestoring}><UserRound data-icon="inline-start" /><span className={sidebar ? "group-data-[collapsible=icon]:hidden" : undefined}>登录</span>{!sidebar && <ChevronDown data-icon="inline-end" />}</DropdownMenuTrigger>
    <DropdownMenuContent side={menuSide} align="end" className="w-56">
      <DropdownMenuGroup>
        <DropdownMenuItem onClick={() => { onNavigate?.(); openLogin() }}><Plus />使用新账号登录</DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <SavedAccountMenu />
    </DropdownMenuContent>
  </DropdownMenu>

  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger render={trigger}>
          <AccountTriggerIdentity sidebar={sidebar} profile={profile} uidOnly={mode === "uid"} />
        </DropdownMenuTrigger>
        <DropdownMenuContent side={menuSide} align="end" className="w-60">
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
            <DropdownMenuItem onClick={onNavigate} render={<Link href="/wyy/like/playlists" />}>
              <ListMusic />我的歌单{playlistCount != null && <span className="ml-auto text-muted-foreground">{playlistCount}</span>}
            </DropdownMenuItem>
            {mode !== "uid" && <>
              <DropdownMenuItem onClick={onNavigate} render={<Link href="/wyy/like-songs" />}><Heart />我喜欢的音乐</DropdownMenuItem>
              <DropdownMenuItem onClick={onNavigate} render={<Link href="/wyy/like/albums" />}>
                <Album />收藏的专辑{count?.albumCount != null && <span className="ml-auto text-muted-foreground">{count.albumCount}</span>}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onNavigate} render={<Link href="/wyy/like/artists" />}>
                <Mic2 />收藏的歌手{count?.artistCount != null && <span className="ml-auto text-muted-foreground">{count.artistCount}</span>}
              </DropdownMenuItem>
            </>}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {mode !== "uid" && <SavedAccountMenu currentId={profile.id} />}
          <DropdownMenuGroup>
            {mode !== "uid" && <DropdownMenuItem onClick={() => {
              if (accounts.length < 3) { onNavigate?.(); openLogin(true) }
              else showNotice("最多只能保留 3 个账号", "warning")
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

export function AccountLoginButton({ sidebar = false, isRestoring, onClick }: { sidebar?: boolean; isRestoring: boolean; onClick: () => void }) {
  const loginLabel = isRestoring ? "正在恢复账号…" : "登录"
  return sidebar ? <SidebarMenuButton className="group-data-[collapsible=icon]:justify-center" aria-label={loginLabel} tooltip={loginLabel} onClick={onClick} disabled={isRestoring}>
    {isRestoring ? <Spinner /> : <UserRound />}<span className="group-data-[collapsible=icon]:hidden">{loginLabel}</span>
  </SidebarMenuButton> : <Button variant="outline" onClick={onClick} disabled={isRestoring}>
    {isRestoring ? <Spinner data-icon="inline-start" /> : <UserRound data-icon="inline-start" />}
    {isRestoring ? "正在恢复账号…" : "登录"}
  </Button>
}

export function AccountTriggerIdentity({ sidebar, profile, uidOnly }: { sidebar?: boolean; profile: { avatar?: string; id: string; name: string }; uidOnly?: boolean }) {
  return <>
          <Avatar size={sidebar ? "default" : "sm"}>
            <AvatarImage src={profile.avatar} alt="" />
            <AvatarFallback>{Array.from(profile.name)[0]}</AvatarFallback>
          </Avatar>
          {sidebar ? <div className="grid min-w-0 flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate font-medium">{profile.name}</span>
            <span className="truncate text-xs text-muted-foreground">{uidOnly ? "UID 登录 · " : "UID "}{profile.id}</span>
          </div> : <span className="hidden truncate sm:inline">{profile.name}</span>}
          {sidebar ? <EllipsisVertical className="ml-auto group-data-[collapsible=icon]:hidden" aria-hidden="true" /> : <ChevronDown data-icon="inline-end" />}
  </>
}
