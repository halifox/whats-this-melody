import { AlertCircleIcon, AudioLinesIcon, Disc3Icon, ListPlusIcon, PlayIcon, SearchIcon } from "lucide-react"
import { useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "cn"

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { PlayerTrack } from "@/features/player/engine/player"
import { usePlayer } from "@/features/player/player-context"
import { songLevels, usePreferences } from "@/features/settings/preferences"
import { BatchSongActions, SongActions } from "@/features/song-actions"
import type { TrackCallback } from "@/features/song-actions/song-actions"
import { catalogCover, catalogHref, type CatalogEntry, type CatalogKind } from "./catalog-model"

export type { CatalogEntry, CatalogKind } from "./catalog-model"

export function Cover({ url, className }: { url?: string; className?: string }) {
  return (
    <div className={cn("grid shrink-0 place-items-center overflow-hidden bg-muted text-muted-foreground", className)}>
      {url
        ? <img alt="" src={url} className="size-full object-cover" loading="lazy" />
        : <Disc3Icon className="size-1/3 opacity-40" aria-hidden />}
    </div>
  )
}

export function ArtistAvatar({ url, className }: { url?: string; className?: string }) {
  return (
    <Avatar className={className}>
      <AvatarImage src={url} alt="" loading="lazy" />
      <AvatarFallback><AudioLinesIcon aria-hidden /></AvatarFallback>
    </Avatar>
  )
}

export function CatalogGrid({
  entries, kind, shelf = false,
}: { entries: CatalogEntry[]; kind: CatalogKind; shelf?: boolean }) {
  const results = (
    <ul className={cn(
      "gap-3",
      shelf ? "flex w-max px-1 pt-1 pb-4" :
        kind === "video" ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" :
          "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6",
    )}>
      {entries.map((entry) => {
        const description = entry.artistName || entry.artist?.name || entry.creator?.nickname || entry.updateFrequency

        return (
          <li key={entry.id} className={cn("min-w-0", shelf && (kind === "video" ? "w-56" : "w-40"))}>
            <Link href={catalogHref(kind, entry.id)} className="group block h-full rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
              <Card size="sm" className="h-full">
                <CardContent>
                  {kind === "artist"
                    ? <ArtistAvatar url={catalogCover(entry)} className="mx-auto size-20" />
                    : <Cover url={catalogCover(entry)} className={cn("rounded-md", kind === "video" ? "aspect-video" : "aspect-square")} />}
                </CardContent>
                <CardHeader>
                  <CardTitle className="truncate">
                    <span title={entry.name} className="group-hover:underline">{entry.name}</span>
                  </CardTitle>
                  {description && <CardDescription className="truncate">{description}</CardDescription>}
                </CardHeader>
              </Card>
            </Link>
          </li>
        )
      })}
    </ul>
  )

  return shelf ? (
    <ScrollArea className="min-w-0 max-w-full">
      {results}
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  ) : results
}

export function CatalogTabs({ root, tabs, query }: { root: string; tabs: Record<string, string>; query?: URLSearchParams }) {
  const pathname = usePathname()
  const active = Object.keys(tabs).find((key) => pathname === `${root}/${key}`)

  return (
    <nav aria-label="内容分类" className="flex flex-wrap gap-1">
      {Object.entries(tabs).map(([key, label]) => (
        <Link
          key={key}
          className={buttonVariants({ variant: key === active ? "secondary" : "ghost" })}
          href={`${root}/${key}${query?.size ? `?${query}` : ""}`}
          aria-current={key === active ? "page" : undefined}
        >
          {label}
        </Link>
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
        {[1, 2, 3].map((line) => (
          <div key={line} className="flex items-center gap-3">
            <Skeleton className="size-10 shrink-0" />
            <Skeleton className="h-4 w-48 max-w-full" />
          </div>
        ))}
      </div>
    )
  }
  if (error) return (
    <Alert variant="destructive">
      <AlertCircleIcon />
      <AlertTitle>载入失败</AlertTitle>
      <AlertDescription>{error.message}</AlertDescription>
      {retry && <AlertAction><Button variant="outline" size="sm" onClick={() => void retry()}>重试</Button></AlertAction>}
    </Alert>
  )
  if (empty) return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon"><AudioLinesIcon /></EmptyMedia>
        <EmptyTitle>暂无内容</EmptyTitle>
      </EmptyHeader>
    </Empty>
  )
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
          {filterable && (
            <InputGroup className="w-full sm:ml-auto sm:w-56">
              <InputGroupAddon><SearchIcon /></InputGroupAddon>
              <InputGroupInput type="search" aria-label="筛选当前列表"
                placeholder="筛选当前列表" value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
            </InputGroup>
          )}
        </div>
      )}
      {!first && filterable ? <CatalogState empty>{null}</CatalogState> : (
        <Table className="table-fixed" aria-label="歌曲">
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className="w-10 text-center"><span aria-label="序号">#</span></TableHead>
              <TableHead scope="col">歌曲</TableHead>
              {showSongAlbum && <TableHead scope="col" className="hidden w-1/4 md:table-cell">专辑</TableHead>}
              {showSongQuality && <TableHead scope="col" className="hidden w-20 lg:table-cell">音质</TableHead>}
              {showSongDuration && <TableHead scope="col" className="hidden w-16 text-right sm:table-cell">时长</TableHead>}
              {showSongOperations && <TableHead scope="col" className={cn("text-right", trackActions ? "w-28" : "w-20")}>操作</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((track, index) => {
              const quality = disableAiAudio ? track.catalogNonAiQuality : track.catalogQuality
              return (
                <TableRow key={`${track.id}-${index}`}>
                  <TableCell className="px-0 text-center">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="group/play"
                      aria-label={`播放 ${track.title}`}
                      onClick={() => void play(track, visible)}
                    >
                      <span className="text-xs tabular-nums group-hover/play:hidden group-focus-visible/play:hidden">{index + 1}</span>
                      <PlayIcon className="hidden group-hover/play:block group-focus-visible/play:block" />
                    </Button>
                  </TableCell>
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-2">
                      <Cover url={track.cover} className="size-9 rounded-md" />
                      <div className="flex min-w-0 flex-col items-start">
                        <Button type="button" variant="link" size="sm" className="max-w-full justify-start px-0" onClick={() => void play(track, visible)}>
                          <span className="truncate">{label(track.title)}
                            {!!track.aliases?.length && <span className="ml-2 text-xs font-normal text-muted-foreground">{track.aliases.join(" / ")}</span>}
                          </span>
                        </Button>
                        {showSongArtist && <div className="max-w-full truncate text-xs text-muted-foreground">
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
                  </TableCell>
                  {showSongAlbum && <TableCell className="hidden truncate md:table-cell">
                    {track.album?.id
                      ? <Link href={catalogHref("album", track.album.id)} className="hover:underline">{label(track.album.name)}</Link>
                      : track.album?.name && label(track.album.name)}
                  </TableCell>}
                  {showSongQuality && <TableCell className="hidden lg:table-cell">
                    {quality && <Badge variant="secondary">{songLevels.find(({ value }) => value === quality)?.label ?? quality}</Badge>}
                  </TableCell>}
                  {showSongDuration && <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">
                    {track.duration !== undefined && formatTime(track.duration)}
                  </TableCell>}
                  {showSongOperations && <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        aria-label={`将 ${track.title} 加入播放队列`}
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => enqueue(track)}
                      ><ListPlusIcon /></Button>
                      {trackActions ? trackActions(track) : <SongActions track={track} onRemoveFromPlaylist={onRemoveFromPlaylist} />}
                    </div>
                  </TableCell>}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
