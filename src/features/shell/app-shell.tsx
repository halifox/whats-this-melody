import { appName, pageTitles } from "@/lib/page-titles"
import { ArrowDownWideNarrow, ArrowLeft, ArrowRight, AudioLines, CalendarDays, Cloud, Compass, Heart, History, House, ListMusic, Menu, Monitor, Moon, MoreHorizontal, Music, PanelLeftClose, PanelLeftOpen, Radio, Settings2, Star, Sun, X } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button, buttonVariants } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, useSidebar } from "@/components/ui/sidebar"
import { HeartbeatModeButton } from "@/features/library/heartbeat-mode-button"
import { LocalPlaylistSidebar } from "@/features/library/local-playlist-controls"
import { AccountControl, CreatePlaylistButton } from "@/features/library/library-controls"
import { useLibrary } from "@/features/library/library-context"
import { useLibraryCollection } from "@/features/library/library-queries"
import { PlayerBar } from "@/features/now-playing/player-bar"
import { updatePreferences, usePreferences, type SidebarItem } from "@/features/settings/preferences"
import { useStreamingEnabled } from "@/features/streaming/servers"
import { QqAccountControl } from "@/features/qq/qq-account"
import { MusicPlatformSwitch, QqNavigation, QqSearchBox } from "@/features/qq/qq-navigation"
import { isQqPath, settingsRoot, wyyHref } from "@/lib/music-platform"
import { SiteSearch } from "./site-search"
import { usePageScroll } from "./use-page-scroll"
import "./shell.css"

type NavItem = { label: string; path: string; icon: LucideIcon; preference?: SidebarItem; enabled?: boolean }

function NavigationLink({ item, children }: { item: NavItem; children?: ReactNode }) {
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const { isMobile, state, setOpenMobile } = useSidebar()
  const target = new URL(item.path, "https://music.local")
  const activePath = pathname.replace(/^\/(?:qq|wyy)(?=\/|$)/, "") || "/"
  const href = item.path === "/settings" ? settingsRoot(pathname) : wyyHref(item.path, pathname)
  const isActive = target.search
    ? activePath === target.pathname && new URLSearchParams(search).get("id") === target.searchParams.get("id")
    : item.path === "/radio-hot"
      ? ["/radio-hot", "/radio-type", "/radio"].includes(activePath)
      : activePath === item.path || (item.path !== "/" && activePath.startsWith(`${item.path}/`))
  const Icon = item.icon

  return (
    <SidebarMenuButton
      render={<Link href={href} aria-label={item.label} aria-current={isActive ? "page" : undefined} onClick={() => setOpenMobile(false)} />}
      isActive={isActive}
      tooltip={!isMobile && state === "collapsed" ? item.label : undefined}
    >
      {children ?? <Icon aria-hidden="true" />}
      <span>{item.label}</span>
    </SidebarMenuButton>
  )
}

function Navigation() {
  const preferences = usePreferences()
  const library = useLibrary()
  const streamingEnabled = useStreamingEnabled()
  const playlists = useLibraryCollection("playlists")
  const { isMobile, state, setOpenMobile } = useSidebar()
  const collapsed = !isMobile && state === "collapsed"
  const primary: NavItem[] = [
    { label: pageTitles.home, path: "/", icon: House },
    { label: pageTitles.dailySongs, path: "/daily-songs", icon: CalendarDays, enabled: library.canManageLibrary },
    { label: pageTitles.discover, path: "/discover", icon: Compass, preference: "discover" },
    { label: pageTitles.personalFm, path: "/personal-fm", icon: Radio, preference: "personal-fm", enabled: Boolean(library.profile) },
    { label: pageTitles.radio, path: "/radio-hot", icon: AudioLines, preference: "radio-hot" },
  ]
  const collection: NavItem[] = [
    { label: pageTitles.likedSongs, path: "/like-songs", icon: Heart },
    { label: pageTitles.collection, path: "/like", icon: Star, preference: "like" },
    { label: pageTitles.cloud, path: "/cloud", icon: Cloud, preference: "cloud", enabled: library.canManageLibrary },
    { label: pageTitles.streaming, path: "/streaming", icon: ArrowDownWideNarrow, enabled: streamingEnabled },
    { label: pageTitles.history, path: "/history", icon: History, preference: "history" },
  ]

  function links(items: NavItem[]) {
    return items.filter(({ enabled, preference }) => enabled !== false && (!preference || !preferences.sidebarHidden.includes(preference)))
      .map((item) => {
        const showHeartbeat = item.path === "/like-songs" && !preferences.sidebarHidden.includes("heartbeat")
        return (
          <SidebarMenuItem key={item.path} className={showHeartbeat ? "flex items-center gap-1 group-data-[collapsible=icon]:flex-col" : undefined}>
            <NavigationLink item={item} />
            {showHeartbeat && <HeartbeatModeButton compact variant="ghost" />}
          </SidebarMenuItem>
        )
      })
  }

  const profileId = library.profile?.id
  const userPlaylists = playlists.data?.filter((item) => item.ownerId && String(item.ownerId) === String(profileId)) ?? []
  const likedPlaylists = playlists.data?.filter((item) => !item.ownerId || String(item.ownerId) !== String(profileId)) ?? []

  function playlistLinks(label: string, key: SidebarItem, items: typeof userPlaylists) {
    const userGroup = key === "user-playlists"
    const localMode = userGroup && preferences.playlistMode === "local"
    if (collapsed || preferences.sidebarHidden.includes(key)) return null
    return (
      <SidebarGroup>
        <div className="flex items-center justify-between gap-2">
          <SidebarGroupLabel>{localMode ? "本地歌单" : label}</SidebarGroupLabel>
          {userGroup && <div className="flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button size="icon-xs" variant="ghost" aria-label="切换歌单来源" title="切换歌单来源" />}><MoreHorizontal /></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup value={preferences.playlistMode} onValueChange={(value) => updatePreferences({ playlistMode: value === "local" ? "local" : "online" })}>
                  <DropdownMenuRadioItem value="online" closeOnClick>在线歌单</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="local" closeOnClick>本地歌单</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            {!localMode && library.canManageLibrary && <CreatePlaylistButton compact />}
          </div>}
        </div>
        <SidebarGroupContent>
          <SidebarMenu>
            {localMode ? <LocalPlaylistSidebar onNavigate={() => setOpenMobile(false)} /> : items.map((item) => (
              <SidebarMenuItem key={item.id}>
                <NavigationLink item={{ label: item.name, path: `/playlist?${new URLSearchParams({ id: item.id })}`, icon: ListMusic }}>
                  {preferences.menuShowCover && item.image ? (
                    <Avatar size="sm"><AvatarImage src={item.image} alt="" loading="lazy" /><AvatarFallback><ListMusic aria-hidden="true" /></AvatarFallback></Avatar>
                  ) : <ListMusic aria-hidden="true" />}
                </NavigationLink>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    )
  }

  return (
    <nav aria-label="音乐导航">
      <SidebarGroup>
        <SidebarGroupContent><SidebarMenu>{links(primary)}</SidebarMenu></SidebarGroupContent>
      </SidebarGroup>
      <Separator />
      <SidebarGroup>
        <SidebarGroupLabel>音乐库</SidebarGroupLabel>
        <SidebarGroupContent><SidebarMenu>{links(collection)}</SidebarMenu></SidebarGroupContent>
      </SidebarGroup>
      {!collapsed && !(preferences.sidebarHidden.includes("user-playlists") && preferences.sidebarHidden.includes("liked-playlists")) && <Separator />}
      {playlistLinks("创建的歌单", "user-playlists", userPlaylists)}
      {playlistLinks("收藏的歌单", "liked-playlists", likedPlaylists)}
    </nav>
  )
}

function SidebarNavigation({ mobile = false }: { mobile?: boolean }) {
  const { setOpenMobile, state } = useSidebar()
  const compact = !mobile && state === "collapsed"
  const pathname = usePathname()
  const qq = isQqPath(pathname)
  return (
    <>
      <SidebarHeader className="flex-row items-center">
        <SidebarMenu className="min-w-0 flex-1">
          <SidebarMenuItem>
            <SidebarMenuButton tooltip={compact ? appName : undefined}
              render={<Link href={qq ? "/qq" : wyyHref("/", pathname)} aria-label={appName} onClick={() => setOpenMobile(false)} />}>
              <Music aria-hidden="true" /><span>{appName}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem><MusicPlatformSwitch compact={compact} /></SidebarMenuItem>
        </SidebarMenu>
        {mobile && (
          <SheetClose render={<Button variant="ghost" size="icon-sm" aria-label="关闭导航" />}>
            <X aria-hidden="true" />
          </SheetClose>
        )}
      </SidebarHeader>
      <SidebarContent>{qq ? <QqNavigation /> : <Navigation />}</SidebarContent>
      <Separator />
      <SidebarFooter aria-label="账号与设置">
        <SidebarMenu>
          <SidebarMenuItem><NavigationLink item={{ label: pageTitles.settings, path: "/settings", icon: Settings2 }} /></SidebarMenuItem>
          {qq ? <SidebarMenuItem><QqAccountControl sidebar onNavigate={() => setOpenMobile(false)} /></SidebarMenuItem>
            : <SidebarMenuItem><AccountControl sidebar onNavigate={() => setOpenMobile(false)} /></SidebarMenuItem>}
        </SidebarMenu>
      </SidebarFooter>
    </>
  )
}

function MusicSidebar() {
  const { isMobile } = useSidebar()
  if (isMobile) return null
  return <Sidebar collapsible="icon" variant="inset"><SidebarNavigation /></Sidebar>
}

const themeChoices = [
  { value: "system", label: "自动", icon: Monitor },
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
] as const

function ThemeMenu() {
  const theme = usePreferences((preferences) => preferences.theme)
  const { icon: ThemeIcon, label } = themeChoices.find((choice) => choice.value === theme) ?? themeChoices[0]
  const triggerLabel = `切换主题（${label}）`

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={triggerLabel} title={triggerLabel} />}>
        <ThemeIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup aria-label="主题模式" value={theme} onValueChange={(value) => {
          const choice = themeChoices.find((option) => option.value === value)
          if (choice) updatePreferences({ theme: choice.value })
        }}>
          {themeChoices.map(({ value, label, icon: Icon }) => (
            <DropdownMenuRadioItem key={value} value={value} closeOnClick>
              <Icon aria-hidden="true" />
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Toolbar({ timer }: { timer: ReactNode }) {
  const router = useRouter()
  const { open, setOpen, openMobile, setOpenMobile } = useSidebar()
  const pathname = usePathname()
  const historyUrl = `${pathname}?${useSearchParams().toString()}`
  const knownHistory = useRef({ index: 0, last: 0 })
  const [historyDirections, setHistoryDirections] = useState({ back: false, forward: false })
  useEffect(() => {
    const navigation = (window as Window & { navigation?: EventTarget & { canGoBack: boolean; canGoForward: boolean } }).navigation
    if (!navigation) {
      // Stamp only entries this app has observed; never infer a forward destination.
      const marker = window.history.state?.musicHistoryIndex
      const known = knownHistory.current
      if (typeof marker === "number") known.index = marker
      else {
        known.index = known.last + 1
        known.last = known.index
        window.history.replaceState({ ...window.history.state, musicHistoryIndex: known.index }, "")
      }
      setHistoryDirections({ back: known.index > 1, forward: known.index < known.last })
      return
    }
    let disposed = false
    const update = () => queueMicrotask(() => {
      // Next can replace a history entry while React is committing navigation.
      if (!disposed) setHistoryDirections({ back: navigation.canGoBack, forward: navigation.canGoForward })
    })
    update()
    navigation.addEventListener("currententrychange", update)
    return () => {
      disposed = true
      navigation.removeEventListener("currententrychange", update)
    }
  }, [historyUrl])
  const toggleLabel = open ? "收起侧边栏" : "展开侧边栏"
  return (
    <header className="flex shrink-0 items-center justify-between gap-2 border-b bg-background px-3 py-2 sm:gap-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <Sheet open={openMobile} onOpenChange={setOpenMobile}>
          <SheetTrigger render={<Button variant="ghost" size="icon" className="md:hidden" aria-label="打开导航" />}>
            <Menu aria-hidden="true" />
          </SheetTrigger>
          <SheetContent side="left" className="gap-0" showCloseButton={false}>
            <SheetHeader className="sr-only"><SheetTitle>音乐导航</SheetTitle></SheetHeader>
            <SidebarNavigation mobile />
          </SheetContent>
        </Sheet>
        <div className="hidden shrink-0 items-center gap-1 md:flex">
          <Button variant="ghost" size="icon-sm" title={toggleLabel} aria-label={toggleLabel} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <PanelLeftClose aria-hidden="true" /> : <PanelLeftOpen aria-hidden="true" />}
          </Button>
          <Separator orientation="vertical" className="mx-1 self-stretch" />
          <Button variant="ghost" size="icon-sm" title="返回" aria-label="返回" disabled={!historyDirections.back} onClick={() => router.back()}><ArrowLeft aria-hidden="true" /></Button>
          <Button variant="ghost" size="icon-sm" title="前进" aria-label="前进" disabled={!historyDirections.forward} onClick={() => router.forward()}><ArrowRight aria-hidden="true" /></Button>
        </div>
        <div className="shrink-0 md:hidden"><MusicPlatformSwitch compact /></div>
        {isQqPath(pathname) ? <QqSearchBox /> : <SiteSearch />}
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {timer}
        <ThemeMenu />
      </div>
    </header>
  )
}

export function AppShell({ children, timer }: { children: ReactNode; timer: ReactNode }) {
  const { sidebarCollapsed, routeAnimation } = usePreferences()
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const params = new URLSearchParams(search)
  // Filter, sort and settings-location changes retain the user's reading position.
  const pageIdentity = `${pathname}:${params.get("id") ?? ""}:${/\/(?:qq\/|wyy\/)?search(?:\/|$)/.test(pathname) ? params.get("keyword") ?? "" : ""}`

  const { scroll, rememberScroll } = usePageScroll(pathname, pageIdentity)

  return (
    <SidebarProvider open={!sidebarCollapsed} onOpenChange={(open) => updatePreferences({ sidebarCollapsed: !open })} className="h-dvh min-h-0 overflow-hidden">
      <a href="#main-content" tabIndex={0} onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !scroll.current) return
        event.preventDefault()
        scroll.current.focus({ preventScroll: true })
        scroll.current.scrollTo({ top: 0 })
      }} className={buttonVariants({ className: "sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50" })}>跳至主内容</a>
      <MusicSidebar />
      <SidebarInset className="min-h-0 min-w-0 overflow-hidden">
        <Toolbar timer={timer} />
        <div id="main-content" ref={scroll} tabIndex={-1} onScroll={rememberScroll} onClickCapture={rememberScroll}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
          <div key={pathname} className="music-page mx-auto w-full max-w-screen-2xl px-4 py-5 sm:px-6 lg:px-8 lg:py-8" data-motion={routeAnimation}>{children}</div>
        </div>
        <PlayerBar />
      </SidebarInset>
    </SidebarProvider>
  )
}
