'use client'

import { Copy, ExternalLink, Link2, MoreHorizontal } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { toast } from "@/components/ui/toast"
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

export function ResourceActions({ kind, id, name, external }: {
  kind?: ResourceKind
  id: string | number
  name: string
  external?: { url: string; label: string }
}) {
  const { shareUrlFormat } = usePreferences()
  const shareKind = kind && (/^[1-9]\d*$/.test(String(id)) ||
    kind === "video" && /^[A-Za-z\d_-]{4,64}$/.test(String(id))) ? kind : undefined
  const shareUrl = external?.url ?? (shareKind ? resourceShareUrl(shareKind, id, shareUrlFormat) : undefined)
  const openUrl = external?.url ?? (shareKind ? resourceShareUrl(shareKind, id, "web") : undefined)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        <MoreHorizontal data-icon="inline-start" />更多操作
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {shareUrl && openUrl && <>
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => void copyResource(shareUrl, "已复制分享链接")}>
              <Link2 />复制分享链接
            </DropdownMenuItem>
            <DropdownMenuItem render={<a href={openUrl} target="_blank" rel="noreferrer" />}>
              <ExternalLink />{external?.label ?? "在网易云音乐打开"}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
        </>}
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => void copyResource(name, "已复制名称")}><Copy />复制名称</DropdownMenuItem>
          <DropdownMenuItem onClick={() => void copyResource(String(id), "已复制 ID")}><Copy />复制 ID</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
