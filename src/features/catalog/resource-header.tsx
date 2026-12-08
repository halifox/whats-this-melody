"use client"

import { SkeletonLine } from "@/components/ui/skeleton-line"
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
import { LoadingStatus } from "@/components/ui/loading-status"
import { Skeleton } from "@/components/ui/skeleton"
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
  return <ResourceHeaderLayout
    name={name} details={details}
    cover={showCover ? artist
      ? <ArtistAvatar url={cover} className={resourceCoverClass} />
      : <Cover url={cover} className={resourceCoverClass} />
      : undefined}
    description={description && <div role="region" aria-label={`${name}简介`} tabIndex={0} className="max-h-28 overflow-y-auto">
      <p className="wrap-anywhere whitespace-pre-line pr-3 text-sm text-muted-foreground">{description}</p>
    </div>}
    actions={(tracks || actions) && <>{tracks && <PlayAllButton tracks={tracks} />}{actions}</>}
  />
}

const resourceCoverClass = "size-20 shrink-0 rounded-lg sm:size-36"

function ResourceHeaderLayout({ name, details, cover, description, actions, loading }: {
  name: ReactNode
  details?: ReactNode
  cover?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  loading?: boolean
}) {
  return <Card className="min-w-0" aria-busy={loading || undefined}>
    {loading && <span className="sr-only" role="status">正在加载详情</span>}
    <CardContent className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 items-start gap-2 sm:gap-4">
        {cover}
        <div className="min-w-0 flex-1 self-center"><PageHeader title={name} description={details} /></div>
      </div>
      {description}
    </CardContent>
    {actions && <CardFooter className="flex-wrap gap-2">{actions}</CardFooter>}
  </Card>
}

export function ResourceHeaderSkeleton({ label, showCover = true, description, actions = 0 }: {
  label: string
  showCover?: boolean
  description?: boolean
  actions?: number
}) {
  return <ResourceHeaderLayout loading
    name={<><span className="sr-only">{label}</span><SkeletonLine className="w-32 max-w-full sm:w-56" /></>}
    details={<SkeletonLine className="w-28 max-w-full" />}
    cover={showCover && <Skeleton className={resourceCoverClass} />}
    description={description && <div className="text-sm"><SkeletonLine className="w-4/5" /></div>}
    actions={actions > 0 && Array.from({ length: actions }, (_, index) => <Skeleton key={index} className="h-8 w-20" />)}
  />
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

export function ResourceSongSections({ id, type, children, loading }: { id: string; type: 2 | 3; children: ReactNode; loading?: boolean }) {
  const query = useSearchParams()
  const [tab] = useQueryState("tab", parseAsStringLiteral(["songs", "comments"]).withDefault("songs"))
  return (
    <div key={id} className="flex min-w-0 flex-col gap-4">
      <CatalogNavigation root={type === 2 ? "/playlist" : "/album"} tabs={songTabs} active={tab}
        label="详情内容" query={query} queryTab={{ name: "tab", defaultValue: "songs" }} />
      <div hidden={tab !== "songs"}>{children}</div>
      {tab === "comments" && (loading ? <LoadingStatus /> : <CommentPanel id={id} type={type} />)}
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
