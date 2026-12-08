'use client'

import type { PlayerTrack } from "@/features/player/engine/player"
import { type ReactNode } from "react"
import { Heart } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { CatalogState, CatalogTracks } from "@/features/catalog/catalog-content"
import { SongActions } from "@/features/song-actions"
import { useLibrary } from "./library-context"

interface SongListProps {
  tracks?: PlayerTrack[]
  pending?: boolean
  refreshing?: boolean
  error?: Error | null
  retry?: () => unknown
  commands?: ReactNode
  onRemove?: (tracks: readonly PlayerTrack[]) => void | Promise<void>
  onMatch?: (track: PlayerTrack) => void
  onDislike?: (track: PlayerTrack) => Promise<void>
  showFileSize?: boolean
  renderActions?: (track: PlayerTrack, onPlay: () => void) => ReactNode
}

function LibrarySongRowActions({ track, onPlay, onRemove, onMatch, onDislike }: {
  track: PlayerTrack
  onPlay: () => void
  onRemove?: SongListProps["onRemove"]
  onMatch?: SongListProps["onMatch"]
  onDislike?: SongListProps["onDislike"]
}) {
  const { likedSongIds, toggleSongLike, canManageLibrary } = useLibrary()
  const liked = likedSongIds.has(track.id)
  return <>
    {canManageLibrary && <Button variant="ghost" size="icon-sm" aria-label={liked ? "取消喜欢" : "喜欢"} aria-pressed={liked} onClick={() => void toggleSongLike(track.id)}>
      <Heart className={liked ? "fill-current text-primary" : ""} />
    </Button>}
    <SongActions track={track} onPlay={onPlay} onRemoveFromPlaylist={onRemove} onMatchCloudTrack={onMatch} onDislike={onDislike} />
  </>
}

export function LibrarySongList({ tracks = [], pending, refreshing, error, retry, commands, onRemove, onMatch, onDislike, showFileSize, renderActions }: SongListProps) {
  const trackActions = renderActions ?? ((track: PlayerTrack, onPlay: () => void) => <LibrarySongRowActions track={track} onPlay={onPlay}
    onRemove={onRemove} onMatch={onMatch} onDislike={onDislike} />)
  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          <CardTitle><h2>歌曲</h2></CardTitle>
          {!pending && <CardDescription>{tracks.length} 首</CardDescription>}
        </div>
        {commands && <CardAction className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2 self-auto">
          {commands}
        </CardAction>}
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-3">
        {refreshing && !pending && <span role="status" className="sr-only">正在刷新歌曲…</span>}
        {error && tracks.length > 0 && <Alert variant="destructive">
          <AlertDescription className="wrap-anywhere">{error.message}</AlertDescription>
          {retry && <AlertAction><Button variant="outline" size="sm" onClick={() => void retry()}>重试</Button></AlertAction>}
        </Alert>}
        <CatalogState pending={pending} fallback={<CatalogTracks loading filterable showFileSize={showFileSize} trackActions={trackActions} />} error={tracks.length ? undefined : error} empty={tracks.length === 0} retry={retry}>
          <CatalogTracks tracks={tracks} filterable showFileSize={showFileSize} onRemoveFromPlaylist={onRemove}
            songActionOptions={() => ({ onMatchCloudTrack: onMatch, onDislike })}
            trackActions={trackActions} />
        </CatalogState>
      </CardContent>
    </Card>
  )
}
