"use client"

import { AudioLines, CalendarDays, Cloud, ChevronDown, Compass, Heart, History, House, ListMusic, Music, Radio, Search, Trophy, Users, Video } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { InputGroup, InputGroupButton, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"
import { usePreferences } from "@/features/settings/preferences"
import { isQqPath, platformHref } from "@/lib/music-platform"
import { pageTitles } from "@/lib/page-titles"

export function MusicPlatformSwitch({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname()
  const keyword = useSearchParams().get("keyword")
  const { setOpenMobile } = useSidebar()
  const current = isQqPath(pathname) ? "qq" : "wyy"
  return <DropdownMenu>
    <DropdownMenuTrigger render={<Button variant="ghost" size={compact ? "icon-sm" : "sm"} aria-label="切换音乐平台" className="max-w-full" />}>
      <Music data-icon="inline-start" />
      {!compact && <span className="truncate">{current === "qq" ? "QQ 音乐" : "网易云音乐"}</span>}
      {!compact && <ChevronDown data-icon="inline-end" />}
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start">
      <DropdownMenuGroup>
        {([["wyy", "网易云音乐"], ["qq", "QQ 音乐"]] as const).map(([platform, label]) =>
          <DropdownMenuItem key={platform} disabled={current === platform}
            render={<Link href={platformHref(platform, pathname, keyword)} onClick={() => setOpenMobile(false)} />}>
            {label}
          </DropdownMenuItem>)}
      </DropdownMenuGroup>
    </DropdownMenuContent>
  </DropdownMenu>
}

const navigation = [
  { label: "音乐馆", links: [
    ["/qq", "音乐馆", House], ["/qq/playlists", "分类歌单", Compass], ["/qq/toplists", "排行榜", Trophy],
    ["/qq/new", "新歌新碟", AudioLines], ["/qq/artists", "歌手", Users], ["/qq/mvs", "MV", Video],
  ] },
  { label: "为你推荐", links: [
    ["/qq/daily", "每日 30 首", CalendarDays], ["/qq/fm", "私人 FM", Radio],
  ] },
  { label: "我的音乐", links: [
    ["/qq/liked", "我喜欢", Heart], ["/qq/library", "我的收藏", ListMusic], ["/qq/cloud", "音乐云盘", Cloud],
    ["/qq/history", pageTitles.history, History],
  ] },
] as const

export function QqNavigation() {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()
  const hideHistory = usePreferences((preferences) => preferences.sidebarHidden.includes("history"))
  return <nav aria-label="QQ 音乐导航">
    {navigation.map(({ label, links }) => <SidebarGroup key={label}>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent><SidebarMenu>
        {links.filter(([href]) => href !== "/qq/history" || !hideHistory).map(([href, title, Icon]) => <SidebarMenuItem key={href}>
          <SidebarMenuButton tooltip={title} isActive={pathname === href}
            render={<Link href={href} aria-current={pathname === href ? "page" : undefined} onClick={() => setOpenMobile(false)} />}>
            <Icon aria-hidden /><span>{title}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>)}
      </SidebarMenu></SidebarGroupContent>
    </SidebarGroup>)}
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
