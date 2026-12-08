"use client"

import { SkeletonLine } from "@/components/ui/skeleton-line"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { parseAsStringLiteral, useQueryState } from "nuqs"
import { useMutation } from "@tanstack/react-query"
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
import { Spinner } from "@/components/ui/spinner"
import { ArtistAvatar, Cover } from "./catalog-content"

export function ResourceHeader({
  name, cover, description, details, actions, tracks, loadTracks, artist, showCover = true,
}: {
  name: string
  cover?: string
  description?: string
  details?: ReactNode
  actions?: ReactNode
  tracks?: PlayerTrack[]
  loadTracks?: () => Promise<PlayerTrack[]>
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
    actions={(tracks || actions) && <>{tracks && <PlayAllButton tracks={tracks} loadTracks={loadTracks} />}{actions}</>}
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

function PlayAllButton({ tracks, loadTracks }: { tracks: PlayerTrack[]; loadTracks?: () => Promise<PlayerTrack[]> }) {
  const { play } = usePlayer()
  const { showNotice } = useLibrary()
  const loadAndPlay = useMutation({
    mutationFn: async () => {
      const all = await loadTracks?.() ?? tracks
      if (all[0]) void play(all[0], all)
    },
    onError: () => showNotice?.("未能加载完整歌单，请重试", "error"),
  })
  return <Button disabled={!tracks.length || loadAndPlay.isPending} onClick={() => {
    if (loadTracks) loadAndPlay.mutate()
    else if (tracks[0]) void play(tracks[0], tracks)
  }}>
    {loadAndPlay.isPending ? <Spinner data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}播放全部
  </Button>
}

export function ResourceTags({ tags, href = (tag) => `/wyy/discover/playlists?${new URLSearchParams({ cat: tag })}` }: {
  tags: string[]
  href?: (tag: string) => string | undefined
}) {
  return tags.map((tag) => {
    const path = href(tag)
    return <Badge key={tag} variant="secondary" render={path ? <Link href={path} /> : undefined}>{tag}</Badge>
  })
}

const songTabs = { songs: "歌曲", comments: "评论" }

export function ResourceSongSections({ id, type, children, loading, root, comments }: {
  id: string
  type: 2 | 3
  children: ReactNode
  loading?: boolean
  root?: string
  comments?: ReactNode
}) {
  const query = useSearchParams()
  const [tab] = useQueryState("tab", parseAsStringLiteral(["songs", "comments"]).withDefault("songs"))
  return (
    <div key={id} className="flex min-w-0 flex-col gap-4">
      <CatalogNavigation root={root ?? (type === 2 ? "/playlist" : "/album")} tabs={songTabs} active={tab}
        label="详情内容" query={query} queryTab={{ name: "tab", defaultValue: "songs" }} />
      <div hidden={tab !== "songs"}>{children}</div>
      {tab === "comments" && (loading ? <LoadingStatus /> : comments ?? <CommentPanel id={id} type={type} />)}
    </div>
  )
}

export function EnqueuePlaylistButton({ tracks, loadTracks }: { tracks: PlayerTrack[]; loadTracks?: () => Promise<PlayerTrack[]> }) {
  const { enqueue } = usePlayer()
  const { showNotice } = useLibrary()
  function addToQueue(selection: PlayerTrack[]) {
    if (!selection.length) return
    enqueue(selection)
    showNotice?.("已加入播放队列", "success")
  }
  const loadAndEnqueue = useMutation({
    mutationFn: async () => addToQueue(await loadTracks?.() ?? tracks),
    onError: () => showNotice?.("未能加载完整歌单，请重试", "error"),
  })
  return <Button variant="outline" disabled={!tracks.length || loadAndEnqueue.isPending} onClick={() => {
    if (loadTracks) loadAndEnqueue.mutate()
    else addToQueue(tracks)
  }}>
    {loadAndEnqueue.isPending ? <Spinner data-icon="inline-start" /> : <ListPlusIcon data-icon="inline-start" />}加入播放队列
  </Button>
}
