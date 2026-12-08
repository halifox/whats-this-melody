"use client"

import { CalendarDays, Cloud, ChevronDown, Compass, Heart, History, House, Music, Radio, Search, Star, Trophy, Users, Video } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { InputGroup, InputGroupButton, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"
import { usePreferences } from "@/features/settings/preferences"
import { SidebarNavigationGroup, SidebarNavigationLink, SidebarPlaylistArtwork, sidebarSections } from "@/features/shell/sidebar-navigation"
import { isQqPath, platformHref } from "@/lib/music-platform"
import { pageTitles } from "@/lib/page-titles"
import { useQqAccount } from "./qq-account"
import { qqEntries } from "./qq-api"
import { isOwnedPlaylist, isQqLikedSongsPlaylist, qqLibraryPlaylistHref, useQqUserPlaylists } from "./qq-library"

const platforms = [
  { id: "wyy", label: "云朵", icon: <Cloud aria-hidden data-icon="inline-start" className="text-destructive" /> },
  { id: "qq", label: "企鹅", icon: <span aria-hidden data-icon="inline-start" className="leading-none">🐧</span> },
] as const

export function MusicPlatformSwitch({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname()
  const keyword = useSearchParams().get("keyword")
  const { setOpenMobile } = useSidebar()
  const [cloud, penguin] = platforms
  const current = isQqPath(pathname) ? penguin : cloud
  const label = `切换音乐平台（当前：${current.label}）`
  return <DropdownMenu>
    <DropdownMenuTrigger render={<Button variant="ghost" size={compact ? "icon-sm" : "sm"} aria-label={label} title={compact ? label : undefined} />}>
      {current.icon}
      {!compact && <span>{current.label}</span>}
      {!compact && <ChevronDown aria-hidden data-icon="inline-end" />}
    </DropdownMenuTrigger>
    <DropdownMenuContent align={compact ? "start" : "end"}>
      <DropdownMenuGroup>
        {platforms.map(({ id, label, icon }) =>
          <DropdownMenuItem key={id} disabled={current.id === id} aria-current={current.id === id ? "true" : undefined}
            render={<Link href={platformHref(id, pathname, keyword)} onClick={() => setOpenMobile(false)} />}>
            {icon}{label}
          </DropdownMenuItem>)}
      </DropdownMenuGroup>
    </DropdownMenuContent>
  </DropdownMenu>
}

const navigation = [
  { label: sidebarSections.discover, links: [
    ["/qq", "音乐馆", House], ["/qq/playlists", "分类歌单", Compass], ["/qq/toplists", "排行榜", Trophy],
    ["/qq/new", "新歌新碟", Music], ["/qq/artists", "歌手", Users], ["/qq/mvs", "MV", Video],
  ] },
  { label: sidebarSections.recommendations, links: [
    ["/qq/daily", "每日 30 首", CalendarDays], ["/qq/fm", "私人 FM", Radio],
  ] },
  { label: sidebarSections.library, links: [
    ["/qq/liked", "我喜欢", Heart], ["/qq/library", "我的收藏", Star], ["/qq/cloud", "音乐云盘", Cloud],
    ["/qq/history", pageTitles.history, History],
  ] },
] as const

const playlistGroups = [
  { label: sidebarSections.createdPlaylists, preference: "user-playlists", owned: true },
  { label: sidebarSections.savedPlaylists, preference: "liked-playlists", owned: false },
] as const

function QqPlaylistNavigation() {
  const pathname = usePathname()
  const playlistId = useSearchParams().get("id")
  const { isMobile, state } = useSidebar()
  const sidebarHidden = usePreferences((preferences) => preferences.sidebarHidden)
  const showCover = usePreferences((preferences) => preferences.menuShowCover)
  const groups = playlistGroups.filter(({ preference }) => !sidebarHidden.includes(preference))
  const visible = (isMobile || state !== "collapsed") && groups.length > 0
  const { accountId } = useQqAccount(visible)
  const playlists = useQqUserPlaylists(accountId, visible)
  if (!visible || !playlists.isSuccess) return null

  return groups.map(({ label, preference, owned }) => {
    const entries = qqEntries("playlist", playlists.data.filter((item) =>
      !isQqLikedSongsPlaylist(item) && isOwnedPlaylist(item) === owned))
    return <SidebarNavigationGroup key={preference} label={label}>
      {entries.map((entry) => (
        <SidebarMenuItem key={entry.id}>
          <SidebarNavigationLink href={qqLibraryPlaylistHref(entry, owned)} label={entry.name}
            active={pathname === "/qq/playlist" && playlistId === String(entry.id)}>
            <SidebarPlaylistArtwork cover={showCover ? entry.picUrl : undefined} />
          </SidebarNavigationLink>
        </SidebarMenuItem>
      ))}
    </SidebarNavigationGroup>
  })
}

export function QqNavigation() {
  const pathname = usePathname()
  const hideHistory = usePreferences((preferences) => preferences.sidebarHidden.includes("history"))
  return <nav aria-label="QQ 音乐导航">
    {navigation.map(({ label, links }) => (
      <SidebarNavigationGroup key={label} label={label}>
        {links.filter(([href]) => href !== "/qq/history" || !hideHistory).map(([href, title, Icon]) => <SidebarMenuItem key={href}>
          <SidebarNavigationLink href={href} label={title} active={pathname === href}>
            <Icon aria-hidden />
          </SidebarNavigationLink>
        </SidebarMenuItem>)}
      </SidebarNavigationGroup>
    ))}
    <QqPlaylistNavigation />
  </nav>
}

export function QqSearchBox() {
  const router = useRouter()
  const pathname = usePathname()
  const keyword = useSearchParams().get("keyword") ?? ""
  const section = pathname.startsWith("/qq/search/") ? pathname : "/qq/search/songs"
  return <form className="min-w-0 flex-1 sm:max-w-md" role="search" onSubmit={(event) => {
    event.preventDefault()
    const value = String(new FormData(event.currentTarget).get("keyword") ?? "").trim()
    if (value) router.push(`${section}?${new URLSearchParams({ keyword: value })}`)
  }}>
    <InputGroup>
      <InputGroupInput type="search" name="keyword" aria-label="搜索 QQ 音乐" placeholder="搜索音乐"
        maxLength={60} key={keyword} defaultValue={keyword} data-shell-search />
      <InputGroupAddon align="inline-end">
        <Kbd className="hidden sm:inline-flex">/</Kbd>
        <InputGroupButton type="submit" size="icon-xs" aria-label="搜索"><Search /></InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  </form>
}
