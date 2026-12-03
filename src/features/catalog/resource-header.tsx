"use client"

import Link from "next/link"
import { ListPlusIcon, RefreshCwIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { ReactNode } from "react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { useLibrary } from "@/features/library/library-context"
import { CommentPanel } from "@/features/media/comments"
import { usePlayer, type PlayerTrack } from "@/features/player/player-context"
import { cn } from "@/lib/utils"
import { ArtistAvatar, Cover } from "./catalog-content"

export function ResourceHeader({
  name, cover, description, details, actions, artist, showCover = true,
}: {
  name: string
  cover?: string
  description?: string
  details?: ReactNode
  actions?: ReactNode
  artist?: boolean
  showCover?: boolean
}) {
  return (
    <header className="min-w-0">
      <Card>
        <div className={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4", showCover && "sm:grid-cols-[auto_minmax(0,1fr)]")}>
          {showCover && <CardContent>
            {artist
              ? <ArtistAvatar url={cover} className="size-28 sm:size-40" />
              : <Cover url={cover} className="size-28 rounded-lg sm:size-40" />}
          </CardContent>}
          <div className="flex min-w-0 flex-col gap-3 sm:gap-4">
            <CardHeader className="min-w-0">
              <CardTitle><h1 className="[overflow-wrap:anywhere] text-3xl font-semibold tracking-tight sm:text-4xl">{name}</h1></CardTitle>
              {details && <CardDescription className="flex min-w-0 flex-wrap items-center gap-2 [overflow-wrap:anywhere] *:min-w-0 *:max-w-full *:whitespace-normal">{details}</CardDescription>}
            </CardHeader>
            {description && (
              <CardContent>
                <div role="region" aria-label={`${name}简介`} tabIndex={0} className="max-h-28 overflow-y-auto">
                  <p className="whitespace-pre-line [overflow-wrap:anywhere] pr-3 text-sm text-muted-foreground">{description}</p>
                </div>
              </CardContent>
            )}
          </div>
        </div>
        {actions && <CardFooter className="flex-wrap gap-2">{actions}</CardFooter>}
      </Card>
    </header>
  )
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

export function RefreshResourceButton({ refreshing, refresh }: { refreshing: boolean; refresh: () => unknown }) {
  return <Button variant="outline" disabled={refreshing} onClick={() => void refresh()}>
    {refreshing ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />}
    刷新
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
