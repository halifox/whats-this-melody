"use client"

import Link from "next/link"
import { ListPlusIcon, PlayIcon, RefreshCwIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { ReactNode } from "react"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { PageHeader } from "@/features/shell/page-header"
import { useLibrary } from "@/features/library/library-context"
import { CommentPanel } from "@/features/media/comments"
import { usePlayer, type PlayerTrack } from "@/features/player/player-context"
import { ArtistAvatar, Cover } from "./catalog-content"

export function ResourceHeader({
  name, cover, description, details, actions, headerAction, tracks, artist, showCover = true,
}: {
  name: string
  cover?: string
  description?: string
  details?: ReactNode
  actions?: ReactNode
  headerAction?: ReactNode
  tracks?: PlayerTrack[]
  artist?: boolean
  showCover?: boolean
}) {
  return (
    <Card className="min-w-0">
      <CardContent className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 items-start gap-2 sm:gap-4">
          {showCover && (artist
            ? <ArtistAvatar url={cover} className="size-20 shrink-0 sm:size-36" />
            : <Cover url={cover} className="size-20 shrink-0 rounded-lg sm:size-36" />)}
          <div className="min-w-0 flex-1 self-center"><PageHeader title={name} description={details} /></div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </div>
        {description && (
          <div role="region" aria-label={`${name}简介`} tabIndex={0} className="max-h-28 overflow-y-auto">
            <p className="wrap-anywhere whitespace-pre-line pr-3 text-sm text-muted-foreground">{description}</p>
          </div>
        )}
      </CardContent>
      {(tracks || actions) && <CardFooter className="flex-wrap gap-2">
        {tracks && <PlayAllButton tracks={tracks} />}
        {actions}
      </CardFooter>}
    </Card>
  )
}

function PlayAllButton({ tracks }: { tracks: PlayerTrack[] }) {
  const { play } = usePlayer()
  const first = tracks[0]
  return <Button disabled={!first} onClick={() => { if (first) void play(first, tracks) }}>
    <PlayIcon data-icon="inline-start" />播放全部
  </Button>
}

export function ResourceTags({ tags }: { tags: string[] }) {
  return tags.map((tag) => <Badge key={tag} variant="secondary"
    render={<Link href={`/discover/playlists?${new URLSearchParams({ cat: tag })}`} />}>{tag}</Badge>)
}

export function ResourceSongTabs({ id, type, children }: { id: string; type: 2 | 3; children: ReactNode }) {
  return (
    <Tabs key={id} defaultValue="songs" className="gap-4">
      <TabsList variant="line" aria-label="详情内容">
        <TabsTrigger value="songs">歌曲</TabsTrigger>
        <TabsTrigger value="comments">评论</TabsTrigger>
      </TabsList>
      <TabsContent value="songs" keepMounted>{children}</TabsContent>
      <TabsContent value="comments"><CommentPanel id={id} type={type} /></TabsContent>
    </Tabs>
  )
}

export function RefreshResourceButton({ refreshing, refresh, label = "刷新" }: { refreshing: boolean; refresh: () => unknown; label?: string }) {
  return <Button variant="outline" size="icon-sm" aria-label={label} title={label} disabled={refreshing} onClick={() => void refresh()}>
    {refreshing ? <Spinner /> : <RefreshCwIcon />}
  </Button>
}

export function EnqueuePlaylistButton({ tracks }: { tracks: PlayerTrack[] }) {
  const { enqueue } = usePlayer()
  const { showNotice } = useLibrary()
  return <Button variant="outline" disabled={!tracks.length} onClick={() => {
    enqueue(tracks)
    showNotice?.("已加入播放队列", "success")
  }}>
    <ListPlusIcon data-icon="inline-start" />加入播放队列
  </Button>
}
