"use client"

import { ChevronDown, Cloud } from "lucide-react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useSidebar } from "@/components/ui/sidebar"
import { isQqPath, platformHref } from "@/lib/music-platform"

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
