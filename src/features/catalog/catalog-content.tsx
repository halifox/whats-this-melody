import { AudioLinesIcon, Disc3Icon, ListPlusIcon, PlayIcon } from "lucide-react"
import { useState, type ReactNode } from "react"
import Link from "next/link"
import { NavLink } from "@/features/shell/nav-link"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import type { PlayerTrack } from "@/features/player/engine/player"
import { usePlayer } from "@/features/player/player-context"
import { songLevels, usePreferences } from "@/features/settings/preferences"
import { BatchSongActions, SongActions } from "@/features/song-actions"
import type { TrackCallback } from "@/features/song-actions/song-actions"
import { catalogCover, catalogHref, type CatalogEntry, type CatalogKind } from "./catalog-model"

export type { CatalogEntry, CatalogKind } from "./catalog-model"

export function Cover({ url, className }: { url?: string; className?: string }) {
  return (
    <div className={`grid shrink-0 place-items-center overflow-hidden bg-muted text-muted-foreground ${className ?? ""}`}>
      {url
        ? <img alt="" src={url} className="size-full object-cover" loading="lazy" />
        : <Disc3Icon className="size-1/3 opacity-40" aria-hidden />}
    </div>
  )
}

export function CatalogGrid({ entries, kind }: { entries: CatalogEntry[]; kind: CatalogKind }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {entries.map((entry) => (
        <li key={entry.id} className="min-w-0">
          <Link href={catalogHref(kind, entry.id)} className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
            <Cover
              url={catalogCover(entry)}
              className={`${kind === "video" ? "aspect-video" : "aspect-square"} transition-[filter] group-hover:brightness-90 ${kind === "artist" ? "rounded-full" : "rounded-lg"}`}
            />
            <span className="mt-2 block truncate text-sm font-medium group-hover:underline" title={entry.name}>{entry.name}</span>
            {(entry.artistName || entry.artist?.name || entry.creator?.nickname || entry.updateFrequency) && (
              <span className="block truncate text-xs text-muted-foreground">
                {entry.artistName || entry.artist?.name || entry.creator?.nickname || entry.updateFrequency}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function CatalogTabs({ root, tabs, query }: { root: string; tabs: Record<string, string>; query?: URLSearchParams }) {
  return (
    <nav aria-label="内容分类" className="flex flex-wrap gap-1 border-b pb-1">
      {Object.entries(tabs).map(([key, label]) => (
        <NavLink
          key={key}
          href={`${root}/${key}${query?.size ? `?${query}` : ""}`}
          end
          className={({ isActive }) => `rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring ${isActive ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
        >{label}</NavLink>
      ))}
    </nav>
  )
}

export function CatalogState({
  pending,
  error,
  empty,
  retry,
  children,
}: {
  pending?: boolean
  error?: Error | null
  empty?: boolean
  retry?: () => unknown
  children: ReactNode
}) {
  if (pending) {
    return (
      <div role="status" aria-label="正在加载" className="flex flex-col gap-3">
        {[1, 2, 3, 4, 5].map((line) => <Skeleton key={line} className="h-11 w-full rounded-lg" />)}
      </div>
    )
  }
  if (error || empty) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon"><AudioLinesIcon /></EmptyMedia>
          <EmptyTitle>{error ? "载入失败" : "暂无内容"}</EmptyTitle>
          {error && <EmptyDescription>{error.message}</EmptyDescription>}
        </EmptyHeader>
        {error && retry && <Button variant="outline" onClick={() => void retry()}>重试</Button>}
      </Empty>
    )
  }
  return children
}

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`
}

export function CatalogTracks({
  tracks,
  showPlayAll = true,
  onRemoveFromPlaylist,
  trackActions,
  filterable = false,
}: {
  tracks: (PlayerTrack & { catalogQuality?: string; catalogNonAiQuality?: string })[]
  showPlayAll?: boolean
  onRemoveFromPlaylist?: TrackCallback
  trackActions?: (track: PlayerTrack) => ReactNode
  filterable?: boolean
}) {
  const { play, enqueue } = usePlayer()
  const { showSongAlbum, showSongArtist, showSongDuration, showSongOperations, showSongQuality, hideBracketedContent, disableAiAudio } = usePreferences()
  const [search, setSearch] = useState("")
  const keyword = search.trim().toLocaleLowerCase()
  const visible = filterable && keyword
    ? tracks.filter((track) => [track.title, track.album?.name, ...(track.aliases ?? []), ...track.artists.map((artist) => artist.name)]
      .some((value) => value?.toLocaleLowerCase().includes(keyword)))
    : tracks
  const first = visible[0]
  const label = (value: string) => hideBracketedContent ? value.replace(/\([^()]*\)|（[^（）]*）|\[[^\]]*\]|【[^【】]*】/g, "").trim() || value : value

  return (
    <div className="flex flex-col gap-3">
      {(filterable || (first && (showPlayAll || showSongOperations))) && (
        <div className="flex flex-wrap items-center gap-2">
          {first && showPlayAll && <Button onClick={() => void play(first, visible)}><PlayIcon data-icon="inline-start" /> 播放全部</Button>}
          {first && showSongOperations && <BatchSongActions tracks={visible} onRemoveFromPlaylist={onRemoveFromPlaylist} />}
          {filterable && <Input className="w-full sm:ml-auto sm:w-56" type="search" aria-label="筛选当前列表"
            placeholder="筛选当前列表" value={search} onChange={(event) => setSearch(event.currentTarget.value)} />}
        </div>
      )}
      {!first && filterable ? <CatalogState empty>{null}</CatalogState> : <ol className="divide-y divide-border rounded-lg border">
        {visible.map((track, index) => {
          const quality = disableAiAudio ? track.catalogNonAiQuality : track.catalogQuality
          return (
            <li key={`${track.id}-${index}`} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-2 hover:bg-muted/45 ${showSongAlbum ? "md:grid-cols-[minmax(0,1fr)_minmax(0,0.45fr)_auto]" : ""}`}>
              <div className="flex min-w-0 items-center gap-2">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="group/play shrink-0 text-muted-foreground hover:text-foreground"
                  aria-label={`播放 ${track.title}`}
                  onClick={() => void play(track, visible)}
                >
                  <span className="text-xs tabular-nums group-hover/play:hidden group-focus-visible/play:hidden">{index + 1}</span>
                  <PlayIcon className="hidden group-hover/play:block group-focus-visible/play:block" />
                </Button>
                <Cover url={track.cover} className="size-9 rounded-md" />
                <div className="min-w-0">
                  <button type="button" className="block w-full truncate text-left text-sm font-medium hover:underline" onClick={() => void play(track, visible)}>
                    {label(track.title)}
                    {!!track.aliases?.length && <span className="ml-2 text-xs font-normal text-muted-foreground">{track.aliases.join(" / ")}</span>}
                  </button>
                  {showSongArtist && <div className="truncate text-xs text-muted-foreground">
                    {track.artists.map((artist, index) => (
                      <span key={`${artist.id ?? artist.name}-${index}`}>
                        {index > 0 && " / "}
                        {artist.id
                          ? <Link href={catalogHref("artist", artist.id)} className="hover:underline">{label(artist.name)}</Link>
                          : label(artist.name)}
                      </span>
                    ))}
                  </div>}
                </div>
              </div>
              {showSongAlbum && <div className="hidden truncate text-xs text-muted-foreground md:block">
                {track.album?.id
                  ? <Link href={catalogHref("album", track.album.id)} className="hover:underline">{label(track.album.name)}</Link>
                  : track.album?.name && label(track.album.name)}
              </div>}
              <div className="flex items-center gap-1">
                {showSongQuality && quality && (
                  <Badge variant="secondary" className="hidden lg:inline-flex">
                    {songLevels.find(({ value }) => value === quality)?.label ?? quality}
                  </Badge>
                )}
                {showSongOperations && <><Button
                  aria-label={`将 ${track.title} 加入播放队列`}
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => enqueue(track)}
                ><ListPlusIcon /></Button>
                {trackActions ? trackActions(track) : <SongActions track={track} onRemoveFromPlaylist={onRemoveFromPlaylist} />}</>}
                {showSongDuration && track.duration !== undefined && <span className="hidden min-w-9 text-right text-xs text-muted-foreground tabular-nums sm:inline">{formatTime(track.duration)}</span>}
              </div>
            </li>
          )
        })}
      </ol>}
    </div>
  )
}
