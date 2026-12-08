"use client"

import { ListMusic } from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, useSidebar } from "@/components/ui/sidebar"
import { pageTitles } from "@/lib/page-titles"

export const sidebarSections = {
  discover: pageTitles.discover,
  recommendations: "为你推荐",
  library: "音乐库",
  podcasts: "播客",
  createdPlaylists: "创建的歌单",
  savedPlaylists: "收藏的歌单",
} as const

export function SidebarNavigationGroup({ label, actions, children }: {
  label: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <SidebarGroup role="group" aria-label={label}>
      <div className="flex items-center justify-between gap-2 group-data-[collapsible=icon]:hidden">
        <SidebarGroupLabel>{label}</SidebarGroupLabel>
        {actions && <div className="flex items-center gap-1">{actions}</div>}
      </div>
      <SidebarGroupContent><SidebarMenu>{children}</SidebarMenu></SidebarGroupContent>
    </SidebarGroup>
  )
}

export function SidebarNavigationLink({ href, label, active, children }: {
  href: string
  label: string
  active: boolean
  children: ReactNode
}) {
  const { isMobile, state, setOpenMobile } = useSidebar()
  return <SidebarMenuButton isActive={active} tooltip={!isMobile && state === "collapsed" ? label : undefined}
    render={<Link href={href} aria-label={label} aria-current={active ? "page" : undefined} onClick={() => setOpenMobile(false)} />}>
    {children}<span>{label}</span>
  </SidebarMenuButton>
}

export function SidebarPlaylistArtwork({ cover }: { cover?: string }) {
  const icon = <ListMusic aria-hidden="true" />
  if (!cover) return icon
  return <Avatar size="sm">
    <AvatarImage src={cover} alt="" loading="lazy" />
    <AvatarFallback>{icon}</AvatarFallback>
  </Avatar>
}
