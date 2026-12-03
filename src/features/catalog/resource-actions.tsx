'use client'

import Link from "next/link"
import { Copy, ExternalLink, Eye, Link2, MoreHorizontal } from "lucide-react"
import { useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { toast } from "@/components/ui/toast"
import { getLocalPlaylists } from "@/features/library/local-playlists"
import { usePreferences } from "@/features/settings/preferences"
import type { CatalogKind } from "./catalog-model"

type ResourceKind = CatalogKind | "mv"

export function resourceShareUrl(kind: ResourceKind, id: string | number, format: "mobile" | "web") {
  const type = kind === "radio" ? "djradio" : kind
  const root = format === "mobile" ? "https://y.music.163.com/m" : "https://music.163.com/#"
  return `${root}/${type}?${new URLSearchParams({ id: String(id) })}`
}

async function copyResource(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.add({ title: message, type: "success" })
  } catch {
    toast.add({ title: "无法访问剪贴板", type: "error" })
  }
}

export function ResourceActions({
  kind, id, name, href, inline, onPlay, children, playLabel = "播放",
}: {
  kind: ResourceKind
  id: string | number
  name: string
  href?: string
  inline?: boolean
  onPlay?: () => void
  children?: ReactNode
  playLabel?: string
}) {
  const { shareUrlFormat } = usePreferences()
  const [open, setOpen] = useState(false)
  const local = kind === "playlist" && getLocalPlaylists().some((playlist) => playlist.id === String(id))
  const canShare = !local && (/^[1-9]\d*$/.test(String(id)) ||
    kind === "video" && /^[A-Za-z\d_-]{4,64}$/.test(String(id)))
  const share = () => void copyResource(resourceShareUrl(kind, id, shareUrlFormat), "已复制分享链接")
  const copyItems = <>
    <DropdownMenuItem onClick={() => void copyResource(name, "已复制名称")}><Copy />复制名称</DropdownMenuItem>
    <DropdownMenuItem onClick={() => void copyResource(String(id), "已复制 ID")}><Copy />复制 ID</DropdownMenuItem>
  </>
  if (inline) {
    if (!canShare) return null
    return <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        <MoreHorizontal data-icon="inline-start" />更多操作
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={share}><Link2 />复制分享链接</DropdownMenuItem>
          <DropdownMenuItem render={<a href={resourceShareUrl(kind, id, "web")} target="_blank" rel="noreferrer" />}>
            <ExternalLink />在网易云音乐打开
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>{copyItems}</DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  }

  return (
    <div className="h-full" onContextMenu={(event) => {
      event.preventDefault()
      setOpen(true)
    }}>
      {children}
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger render={<Button variant="secondary" size="icon-xs" className="absolute top-2 right-2 z-10" />}
          aria-label={`${name}的更多操作`}><MoreHorizontal /></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {(href || onPlay) && <>
            <DropdownMenuGroup>
              {href && <DropdownMenuItem render={<Link href={href} />}><Eye />查看详情</DropdownMenuItem>}
              {onPlay && <DropdownMenuItem onClick={onPlay}>{playLabel}</DropdownMenuItem>}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>}
          <DropdownMenuGroup>
            {copyItems}
            {canShare && <DropdownMenuItem onClick={share}><Link2 />复制分享链接</DropdownMenuItem>}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
