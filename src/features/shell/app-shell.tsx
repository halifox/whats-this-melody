import { ArrowDownWideNarrow, ArrowLeft, ArrowRight, AudioLines, CalendarDays, Cloud, Compass, Heart, History, House, ListMusic, Menu, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Radio, Settings2, Star } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import Link from "next/link"
import { NavLink } from "@/features/shell/nav-link"
import { useRouter, usePathname, useSearchParams } from "next/navigation"
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { HeartbeatModeButton } from '@/features/library/heartbeat-mode-button'
import { LocalPlaylistSidebar } from '@/features/library/local-playlist-controls'
import { AccountControl, CreatePlaylistButton } from '@/features/library/library-controls'
import { useLibrary } from '@/features/library/library-context'
import { useLibraryCollection } from '@/features/library/library-queries'
import { PlayerBar } from '@/features/now-playing/player-bar'
import type { SidebarItem } from '@/features/settings/preferences'
import { updatePreferences, usePreferences } from '@/features/settings/preferences'
import { useStreamingEnabled } from '@/features/streaming/servers'
import { SiteSearch } from './site-search'
import './shell.css'

type NavItem = { label: string; path: string; icon: LucideIcon; preference?: SidebarItem; enabled?: boolean }

function NavigationLink({ item, collapsed, onNavigate, children }: {
  item: NavItem; collapsed: boolean; onNavigate?: () => void; children?: ReactNode
}) {
  const Icon = item.icon
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const hasQuery = item.path.includes('?')
  const queryActive = `${pathname}?${search}` === item.path
  return (
    <NavLink href={item.path} end={item.path === '/'} aria-current={hasQuery && !queryActive ? false : 'page'} aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined} onClick={onNavigate}
      className={({ isActive }) => `music-nav-link ${(hasQuery ? queryActive : isActive) ? 'music-nav-link-active' : ''} ${collapsed ? 'justify-center' : ''}`}>
      {children ?? <Icon aria-hidden="true" className="size-[18px] flex-none" />}
      {!collapsed && <span className="truncate">{item.label}</span>}
    </NavLink>
  )
}

function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return <Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label="SPlayer 首页">
    <span className="grid size-8 flex-none place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm shadow-primary/25">
      <AudioLines aria-hidden="true" className="size-[18px]" />
    </span>
    {!collapsed && <span className="text-[19px] leading-none font-bold tracking-[-0.07em]">SPlayer</span>}
  </Link>
}

function Navigation({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const preferences = usePreferences()
  const library = useLibrary()
  const streamingEnabled = useStreamingEnabled()
  const playlists = useLibraryCollection('playlists')
  const listening: NavItem[] = [
    { label: '为我推荐', path: '/', icon: House },
    { label: '发现音乐', path: '/discover', icon: Compass, preference: 'discover' },
    { label: '每日推荐', path: '/daily-songs', icon: CalendarDays, enabled: library.canManageLibrary },
    { label: '私人漫游', path: '/personal-fm', icon: Radio, preference: 'personal-fm', enabled: Boolean(library.profile) },
    { label: '播客电台', path: '/radio-hot', icon: AudioLines, preference: 'radio-hot' },
  ]
  const collection: NavItem[] = [
    { label: '我喜欢的音乐', path: '/like-songs', icon: Heart },
    { label: '我的收藏', path: '/like', icon: Star, preference: 'like' },
    { label: '最近播放', path: '/history', icon: History, preference: 'history' },
    { label: '我的云盘', path: '/cloud', icon: Cloud, preference: 'cloud', enabled: library.canManageLibrary },
    { label: '流媒体', path: '/streaming', icon: ArrowDownWideNarrow, enabled: streamingEnabled },
  ]
  function links(items: NavItem[]) {
    return items.filter(({ enabled, preference }) => enabled !== false && (!preference || !preferences.sidebarHidden.includes(preference)))
      .map((item) => item.path === '/like-songs' && !preferences.sidebarHidden.includes('heartbeat')
        ? <div key={item.path} className={`flex ${collapsed ? 'flex-col items-stretch' : 'items-center gap-1'}`}>
          <div className="min-w-0 flex-1"><NavigationLink item={item} collapsed={collapsed} onNavigate={onNavigate} /></div>
          <HeartbeatModeButton compact variant="ghost" />
        </div>
        : <NavigationLink key={item.path} item={item} collapsed={collapsed} onNavigate={onNavigate} />)
  }

  const profileId = library.profile?.id
  const userPlaylists = playlists.data?.filter((item) => item.ownerId && String(item.ownerId) === String(profileId)) ?? []
  const likedPlaylists = playlists.data?.filter((item) => !item.ownerId || String(item.ownerId) !== String(profileId)) ?? []

  function playlistLinks(label: string, key: SidebarItem, items: typeof userPlaylists) {
    const userGroup = key === 'user-playlists'
    const localMode = userGroup && preferences.playlistMode === 'local'
    if (collapsed || (!items.length && !userGroup) || preferences.sidebarHidden.includes(key)) return null
    return (
      <section className="music-nav-group">
        <div className="flex items-center justify-between pr-2">
          <h2 className="music-nav-heading">{localMode ? '本地歌单' : label}</h2>
          {userGroup && <div className="flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button size="icon-xs" variant="ghost" aria-label="切换歌单来源" title="切换歌单来源" />}><MoreHorizontal /></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup value={preferences.playlistMode} onValueChange={(value) => updatePreferences({ playlistMode: value === 'local' ? 'local' : 'online' })}>
                  <DropdownMenuRadioItem value="online" closeOnClick>在线歌单</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="local" closeOnClick>本地歌单</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            {!localMode && library.canManageLibrary && <CreatePlaylistButton compact />}
          </div>}
        </div>
        {localMode ? <LocalPlaylistSidebar onNavigate={onNavigate} /> : items.map((item) => (
          <NavigationLink key={item.id} item={{ label: item.name, path: `/playlist?${new URLSearchParams({ id: item.id })}`, icon: ListMusic }} collapsed={false} onNavigate={onNavigate}>
            {preferences.menuShowCover && item.image ? <img src={item.image} alt="" loading="lazy" className="size-6 flex-none rounded object-cover" /> : <ListMusic className="size-[18px] flex-none" />}
          </NavigationLink>
        ))}
      </section>
    )
  }

  return (
    <nav aria-label="音乐导航" className="space-y-5" data-collapsed={collapsed}>
      <section className="music-nav-group">
        {!collapsed && <h2 className="music-nav-heading">浏览</h2>}
        {links(listening)}
      </section>
      <section className="music-nav-group">
        {!collapsed && <h2 className="music-nav-heading">音乐库</h2>}
        {links(collection)}
      </section>
      {playlistLinks('创建的歌单', 'user-playlists', userPlaylists)}
      {playlistLinks('收藏的歌单', 'liked-playlists', likedPlaylists)}
    </nav>
  )
}

export function AppShell({ children, timer }: { children: ReactNode; timer: ReactNode }) {
  const preferences = usePreferences()
  const [menuOpen, setMenuOpen] = useState(false)
  const router = useRouter()
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const scroll = useRef<HTMLElement>(null)
  const collapsed = preferences.sidebarCollapsed
  const hasPageSpacing = pathname.startsWith('/settings') || /^\/(403|404|500)$/.test(pathname)

  useEffect(() => {
    scroll.current?.scrollTo({ top: 0 })
  }, [pathname, search])

  const settingsLink = <NavLink href="/settings" aria-label="设置" title="设置"
    className={({ isActive }) => `music-nav-link ${isActive ? 'music-nav-link-active' : ''} ${collapsed ? 'justify-center' : ''}`}>
    <Settings2 aria-hidden="true" className="size-[18px] flex-none" />{!collapsed && <span>设置</span>}
  </NavLink>

  return (
    <div className="music-shell" data-sidebar-collapsed={collapsed}>
      <aside className="music-sidebar">
        <div className={`music-brand ${collapsed ? 'justify-center px-0' : 'justify-between'}`}>
          <Brand collapsed={collapsed} />
          {!collapsed && <Button variant="ghost" size="icon-sm" title="收起侧边栏" aria-label="收起侧边栏"
            onClick={() => updatePreferences({ sidebarCollapsed: true })}><PanelLeftClose /></Button>}
        </div>
        <ScrollArea className="min-h-0 flex-1 px-3 pb-4">
          <Navigation collapsed={collapsed} />
        </ScrollArea>
        <div className="music-sidebar-bottom">{settingsLink}</div>
      </aside>
      <header className="music-toolbar">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger render={<Button variant="ghost" size="icon" className="md:hidden" aria-label="打开导航" />}><Menu /></SheetTrigger>
            <SheetContent side="left" className="max-w-72 bg-sidebar text-sidebar-foreground">
              <SheetHeader className="pb-0"><SheetTitle><Brand /></SheetTitle></SheetHeader>
              <ScrollArea className="min-h-0 flex-1 px-3 pb-4">
                <Navigation onNavigate={() => setMenuOpen(false)} />
              </ScrollArea>
              <div className="music-sidebar-bottom"><NavigationLink item={{ label: '设置', path: '/settings', icon: Settings2 }} collapsed={false} onNavigate={() => setMenuOpen(false)} /></div>
            </SheetContent>
          </Sheet>
          <div className="hidden flex-none items-center gap-1 md:flex">
            {collapsed && <Button variant="ghost" size="icon-sm" title="展开侧边栏" aria-label="展开侧边栏"
              onClick={() => updatePreferences({ sidebarCollapsed: false })}><PanelLeftOpen /></Button>}
            <Button variant="ghost" size="icon-sm" title="返回" aria-label="返回" onClick={() => router.back()}><ArrowLeft /></Button>
            <Button variant="ghost" size="icon-sm" title="前进" aria-label="前进" onClick={() => router.forward()}><ArrowRight /></Button>
          </div>
          <SiteSearch />
        </div>
        <div className="flex flex-none items-center gap-1 sm:gap-2">{timer}<AccountControl /></div>
      </header>
      <main id="main-content" ref={scroll} className="music-main">
        <div key={pathname} className="music-page" data-motion={preferences.routeAnimation} data-padded={hasPageSpacing ? undefined : true}>{children}</div>
      </main>
      <div className="music-player"><PlayerBar /></div>
    </div>
  )
}
