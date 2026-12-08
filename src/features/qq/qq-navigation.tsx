"use client"

import { CalendarDays, Cloud, Compass, Heart, History, House, Music, Radio, Star, Trophy, Users, Video } from "lucide-react"
import { usePathname, useSearchParams } from "next/navigation"
import { SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"
import { discoverSectionTitles } from "@/features/catalog/catalog-routes"
import { usePreferences } from "@/features/settings/preferences"
import { SidebarNavigationGroup, SidebarNavigationLink, SidebarPlaylistArtwork, sidebarSections } from "@/features/shell/sidebar-navigation"
import { pageTitles } from "@/lib/page-titles"
import { useQqAccount } from "./qq-account"
import { qqEntries } from "./qq-api"
import { isOwnedPlaylist, isQqLikedSongsPlaylist, QqCreatePlaylistButton, qqLibraryPlaylistHref, useQqUserPlaylists } from "./qq-library"

const navigation = [
  { label: sidebarSections.discover, links: [
    ["/qq", pageTitles.home, House], ["/qq/playlists", discoverSectionTitles.playlists, Compass],
    ["/qq/toplists", discoverSectionTitles.toplists, Trophy], ["/qq/new", discoverSectionTitles.new, Music],
    ["/qq/artists", discoverSectionTitles.artists, Users], ["/qq/mvs", discoverSectionTitles.mvs, Video],
  ] },
  { label: sidebarSections.recommendations, links: [
    ["/qq/daily", pageTitles.dailySongs, CalendarDays], ["/qq/fm", pageTitles.personalFm, Radio],
  ] },
  { label: sidebarSections.library, links: [
    ["/qq/liked", pageTitles.likedSongs, Heart], ["/qq/library", pageTitles.collection, Star], ["/qq/cloud", pageTitles.cloud, Cloud],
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
  const { isMobile, state, setOpenMobile } = useSidebar()
  const sidebarHidden = usePreferences((preferences) => preferences.sidebarHidden)
  const showCover = usePreferences((preferences) => preferences.menuShowCover)
  const groups = playlistGroups.filter(({ preference }) => !sidebarHidden.includes(preference))
  const visible = (isMobile || state !== "collapsed") && groups.length > 0
  const { accountId } = useQqAccount(visible)
  const playlists = useQqUserPlaylists(accountId, visible)
  if (!visible) return null

  return groups.map(({ label, preference, owned }) => {
    const entries = qqEntries("playlist", (playlists.data ?? []).filter((item) =>
      !isQqLikedSongsPlaylist(item) && isOwnedPlaylist(item) === owned))
    return <SidebarNavigationGroup key={preference} label={label}
      actions={owned && <QqCreatePlaylistButton compact onLogin={() => setOpenMobile(false)} />}>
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
