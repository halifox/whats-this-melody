"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { parseAsStringLiteral, useQueryState } from "nuqs"
import { ListPlusIcon, PlayIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { ReactNode } from "react"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { PageHeader } from "@/features/shell/page-header"
import { CatalogNavigation } from "@/features/shell/catalog-navigation"
import { useLibrary } from "@/features/library/library-context"
import { CommentPanel } from "@/features/media/comments"
import { usePlayer, type PlayerTrack } from "@/features/player/player-context"
import { ArtistAvatar, Cover } from "./catalog-content"

export function ResourceHeader({
  name, cover, description, details, actions, tracks, artist, showCover = true,
}: {
  name: string
  cover?: string
  description?: string
  details?: ReactNode
  actions?: ReactNode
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

const songTabs = { songs: "歌曲", comments: "评论" }

export function ResourceSongSections({ id, type, children }: { id: string; type: 2 | 3; children: ReactNode }) {
  const query = useSearchParams()
  const [tab] = useQueryState("tab", parseAsStringLiteral(["songs", "comments"]).withDefault("songs"))
  return (
    <div key={id} className="flex min-w-0 flex-col gap-4">
      <CatalogNavigation root={type === 2 ? "/playlist" : "/album"} tabs={songTabs} active={tab}
        label="详情内容" query={query} queryTab={{ name: "tab", defaultValue: "songs" }} />
      <div hidden={tab !== "songs"}>{children}</div>
      {tab === "comments" && <CommentPanel id={id} type={type} />}
    </div>
  )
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
