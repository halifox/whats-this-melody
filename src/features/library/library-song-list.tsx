'use client'

import type { PlayerTrack } from "@/features/player/engine/player"
import { type ReactNode } from "react"
import { Heart, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { CatalogState, CatalogTracks } from "@/features/catalog/catalog-content"
import { SongActions } from "@/features/song-actions"
import { useLibrary } from "./library-context"

interface SongListProps {
  tracks?: PlayerTrack[]
  pending?: boolean
  refreshing?: boolean
  error?: Error | null
  refresh?: () => unknown
  commands?: ReactNode
  onRemove?: (tracks: readonly PlayerTrack[]) => void | Promise<void>
  onMatch?: (track: PlayerTrack) => void
  onDislike?: (track: PlayerTrack) => Promise<void>
  showFileSize?: boolean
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

export function LibrarySongList({ tracks = [], pending, refreshing, error, refresh, commands, onRemove, onMatch, onDislike, showFileSize }: SongListProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>歌曲</CardTitle>
        <CardDescription>{tracks.length} 首</CardDescription>
        {(commands || refresh) && <div className="flex flex-wrap items-center gap-2">
          {commands}
          {refresh && <Button aria-label={refreshing ? "正在刷新歌曲" : "刷新"} disabled={refreshing} variant="outline" size="icon-sm" onClick={() => void refresh()}>{refreshing ? <Spinner /> : <RefreshCw />}</Button>}
        </div>}
      </CardHeader>
      <CardContent>
        {refreshing && !pending && <div role="status" className="flex items-center gap-2"><Spinner />正在刷新歌曲…</div>}
        {error && tracks.length > 0 && <Alert variant="destructive"><AlertDescription>{error.message}<Button variant="outline" onClick={() => void refresh?.()}>重试</Button></AlertDescription></Alert>}
        <CatalogState pending={pending} error={tracks.length ? undefined : error} empty={tracks.length === 0} retry={refresh}>
          <CatalogTracks tracks={tracks} filterable showFileSize={showFileSize} onRemoveFromPlaylist={onRemove}
            songActionOptions={() => ({ onMatchCloudTrack: onMatch, onDislike })}
            trackActions={(track, onPlay) => <LibrarySongRowActions track={track} onPlay={onPlay}
              onRemove={onRemove} onMatch={onMatch} onDislike={onDislike} />} />
        </CatalogState>
      </CardContent>
    </Card>
  )
}
