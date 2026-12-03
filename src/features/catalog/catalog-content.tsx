import { AlertCircleIcon, AudioLinesIcon, Disc3Icon, HeadphonesIcon, PauseIcon, PlayIcon, SearchIcon } from "lucide-react"
import { useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "cn"
import { useIsMobile } from "@/hooks/use-mobile"

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { PlayerTrack } from "@/features/player/engine/player"
import { usePlayer } from "@/features/player/player-context"
import { songLevels, useCoverVisible, usePreferences } from "@/features/settings/preferences"
import { CategoryNavigation } from "@/features/shell/category-navigation"
import { BatchSongActions, SongActions } from "@/features/song-actions"
import type { TrackCallback } from "@/features/song-actions/song-actions"
import { resolveStreamingArtwork } from "@/features/streaming/servers"
import { formatTime } from "@/features/now-playing/track-text"
import { catalogCover, catalogHref, type CatalogEntry, type CatalogKind } from "./catalog-model"
import { ResourceActions } from "./resource-actions"
import { useResourcePlayback } from "./resource-playback"

export type { CatalogEntry, CatalogKind } from "./catalog-model"

export function Cover({ url, className }: { url?: string; className?: string }) {
  const [failedUrl, setFailedUrl] = useState<string>()
  return (
    <div className={cn("grid shrink-0 place-items-center overflow-hidden bg-muted text-muted-foreground", className)}>
      {url && failedUrl !== url
        ? <img alt="" src={url} className="size-full object-cover" loading="lazy" decoding="async" onError={() => setFailedUrl(url)} />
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

const countFormat = new Intl.NumberFormat("zh-CN", { notation: "compact" })
const dateFormat = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" })

export function CatalogGrid({
  entries, kind, shelf = false, href, hideCover,
}: {
  entries: CatalogEntry[]
  kind: CatalogKind
  shelf?: boolean
  href?: (entry: CatalogEntry) => string
  hideCover?: boolean
}) {
  const { loading, play, restoring, isPlaying } = useResourcePlayback(kind)
  const preferredCover = useCoverVisible(shelf ? "home" : kind)
  const coverVisible = !(hideCover ?? !preferredCover)
  const playable = kind === "playlist" || kind === "album" || kind === "radio"
  const results = (
    <ul className={cn(
      "gap-3",
      shelf ? "flex w-max px-1 pt-1 pb-4" :
        kind === "video" ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" :
          "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6",
    )}>
      {entries.map((entry) => {
        const id = String(entry.id)
        const detailHref = href?.(entry) ?? catalogHref(kind, id)
        const resourceKind = kind === "video" && new URLSearchParams(detailHref.split("?")[1]).get("type") === "mv" ? "mv" : kind
        const byline = entry.artistName || entry.artists?.map(({ name }) => name).filter(Boolean).join(" / ") || entry.artist?.name ||
          entry.creator?.nickname || entry.creator?.name || entry.creator?.userName || entry.dj?.nickname
        const description = entry.description || entry.desc
        const count = entry.playCount
        const videoDuration = kind === "video" ? entry.duration ?? entry.playTime : undefined
        const trackCount = entry.trackCount ?? entry.size
        const timestamp = entry.publishTime || entry.createTime
        const albumDate = timestamp && Number.isFinite(new Date(timestamp).getTime()) ? dateFormat.format(timestamp) : undefined
        const playing = isPlaying(id)
        const pending = loading === id
        const playLabel = playing ? "暂停" : "播放"

        return (
          <li key={entry.id} className={cn("relative min-w-0", shelf && (kind === "video" ? "w-56" : "w-40"))}>
            <ResourceActions kind={resourceKind} id={id} name={entry.name} href={detailHref}
              playLabel={playLabel} onPlay={playable && !pending && !restoring ? () => void play(id) : undefined}>
            <Link href={detailHref} className="block h-full" aria-label={entry.name}>
              <Card size="sm" className="h-full">
                {coverVisible && <CardContent>
                  {kind === "artist"
                    ? <ArtistAvatar url={catalogCover(entry)} className="mx-auto size-20" />
                    : <Cover url={catalogCover(entry)} className={cn("rounded-md", kind === "video" ? "aspect-video" : "aspect-square")} />}
                </CardContent>}
                <CardHeader className={cn(!coverVisible && "pr-16")}>
                  <CardTitle className="truncate">
                    <span title={entry.name}>{entry.name}</span>
                  </CardTitle>
                  {byline && <CardDescription className="truncate">{byline}</CardDescription>}
                  {entry.updateFrequency && <CardDescription className="truncate">{entry.updateFrequency}</CardDescription>}
                  {description && <CardDescription className="line-clamp-1" title={description}>{description}</CardDescription>}
                  {kind === "album" && (trackCount !== undefined || albumDate) &&
                    <CardDescription className="flex flex-wrap gap-x-2">
                      {trackCount !== undefined && <span>{trackCount} 首</span>}
                      {albumDate && <span>{albumDate}</span>}
                    </CardDescription>}
                  {kind === "radio" && entry.programCount !== undefined && <CardDescription>{entry.programCount} 期</CardDescription>}
                  {videoDuration !== undefined && <CardDescription>时长 {formatTime(videoDuration / 1000)}</CardDescription>}
                  {kind !== "album" && count !== undefined && <CardDescription className="flex items-center gap-1" title={`播放 ${count}`}>
                    <HeadphonesIcon className="size-3" aria-hidden />{countFormat.format(count)} 次播放
                  </CardDescription>}
                </CardHeader>
              </Card>
            </Link>
            {playable && <Button type="button" variant="secondary" size="icon-xs"
              className="absolute top-2 right-9 z-10" disabled={pending || restoring} aria-label={`${playLabel} ${entry.name}`}
              onClick={() => void play(id)}>{pending ? <Spinner /> : playing ? <PauseIcon /> : <PlayIcon />}</Button>}
            {kind === "video" && <Link href={detailHref} className={buttonVariants({ variant: "secondary", size: "icon-xs", className: "absolute top-2 right-9 z-10" })}
              aria-label={`播放 ${entry.name}`}><PlayIcon /></Link>}
            </ResourceActions>
          </li>
        )
      })}
    </ul>
  )

  return shelf ? (
    <div role="region" aria-label="横向浏览推荐内容" tabIndex={0} className="min-w-0 max-w-full overflow-x-auto">
      {results}
    </div>
  ) : results
}

export function CatalogNavigation({ root, tabs, query }: { root: string; tabs: Record<string, string>; query?: URLSearchParams }) {
  const pathname = usePathname()
  return <CategoryNavigation label="内容分类" sections={Object.entries(tabs).map(([key, label]) => ({
    label,
    href: `${root}/${key}${query?.size ? `?${query}` : ""}`,
    active: pathname === `${root}/${key}`,
  }))} />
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

export function CatalogTracks({
  tracks,
  showPlayAll = true,
  onRemoveFromPlaylist,
  trackActions,
  filterable = false,
  pageSize = 120,
}: {
  tracks: (PlayerTrack & { catalogQuality?: string; catalogNonAiQuality?: string })[]
  showPlayAll?: boolean
  onRemoveFromPlaylist?: TrackCallback
  trackActions?: (track: PlayerTrack) => ReactNode
  filterable?: boolean
  pageSize?: number
}) {
  const { play } = usePlayer()
  const isMobile = useIsMobile()
  const { showSongAlbum, showSongArtist, showSongDuration, showSongOperations, showSongQuality, hideBracketedContent, disableAiAudio } = usePreferences()
  const [search, setSearch] = useState("")
  const keyword = search.trim().toLocaleLowerCase()
  const visible = filterable && keyword
    ? tracks.filter((track) => [track.title, track.album?.name, ...(track.aliases ?? []), ...track.artists.map((artist) => artist.name)]
      .some((value) => value?.toLocaleLowerCase().includes(keyword)))
    : tracks
  const [display, setDisplay] = useState({ keyword: "", count: pageSize })
  const displayedCount = display.keyword === keyword ? display.count : pageSize
  const displayed = visible.slice(0, displayedCount)
  const first = visible[0]
  const label = (value: string) => hideBracketedContent ? value.replace(/\([^()]*\)|（[^（）]*）|\[[^\]]*\]|【[^【】]*】/g, "").trim() || value : value

  return (
    <div className="flex flex-col gap-3">
      {(filterable || (first && (showPlayAll || showSongOperations))) && (
        <div role="toolbar" aria-label="歌曲列表操作" className="flex flex-wrap items-center gap-2">
          {showPlayAll && <Button disabled={!first} onClick={() => { if (first) void play(first, visible) }}><PlayIcon data-icon="inline-start" /> 播放全部</Button>}
          {first && showSongOperations && first.source !== "streaming" && <BatchSongActions tracks={visible} onRemoveFromPlaylist={onRemoveFromPlaylist} />}
          {filterable && (
            <InputGroup className="w-full sm:ml-auto sm:w-56">
              <InputGroupAddon><SearchIcon /></InputGroupAddon>
              <InputGroupInput type="search" aria-label="筛选当前列表"
                placeholder="筛选当前列表" value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
            </InputGroup>
          )}
        </div>
      )}
      {!first ? <Empty><EmptyHeader><EmptyTitle>{keyword ? "没有匹配的歌曲" : "暂无歌曲"}</EmptyTitle></EmptyHeader>{keyword && <EmptyContent><Button variant="outline" onClick={() => setSearch("")}>清除筛选</Button></EmptyContent>}</Empty> : (
        <>
        {isMobile ? <ul aria-label="歌曲" className="flex flex-col divide-y">
          {displayed.map((track) => <li key={`${track.source}:${track.id}`} className="flex min-w-0 items-center gap-2 py-3">
            <Cover url={track.source === "streaming" ? resolveStreamingArtwork(track) : track.cover} className="size-9 rounded-lg sm:size-10" />
            <div className="grid min-w-0 flex-1 gap-0.5">
              <button type="button" className="min-h-6 truncate rounded-sm text-left text-base font-normal hover:underline focus-visible:outline-2 focus-visible:outline-ring" aria-label={`播放 ${track.title}`} onClick={() => void play(track, visible)}><span>{label(track.title)}{!!track.aliases?.length && <span className="ml-2 text-xs text-muted-foreground">{track.aliases.join(" / ")}</span>}</span></button>
              {showSongArtist && <p className="truncate text-xs text-muted-foreground">{track.artists.map((artist, index) => <span key={`${artist.id ?? artist.name}-${index}`}>
                {index > 0 && " / "}{artist.id && track.source !== "streaming" ? <Link href={catalogHref("artist", artist.id)} className="hover:underline">{label(artist.name)}</Link> : label(artist.name)}
              </span>)}</p>}
              {showSongAlbum && track.album && <p className="truncate text-xs text-muted-foreground">{track.album.id && track.source !== "streaming" ? <Link href={catalogHref("album", track.album.id)} className="hover:underline">{label(track.album.name)}</Link> : label(track.album.name)}</p>}
              {showSongQuality && (disableAiAudio ? track.catalogNonAiQuality : track.catalogQuality) && <Badge variant="secondary">{songLevels.find(({ value }) => value === (disableAiAudio ? track.catalogNonAiQuality : track.catalogQuality))?.label ?? (disableAiAudio ? track.catalogNonAiQuality : track.catalogQuality)}</Badge>}
            </div>
            {showSongDuration && track.duration !== undefined && <span className="text-xs text-muted-foreground tabular-nums">{formatTime(track.duration)}</span>}
            {showSongOperations && <div className="flex shrink-0 items-center gap-1">{trackActions ? trackActions(track) : <SongActions track={track} onRemoveFromPlaylist={onRemoveFromPlaylist} />}</div>}
          </li>)}
        </ul> : <div><Table className="table-fixed" aria-label="歌曲">
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className="w-10 text-center"><span aria-label="序号">#</span></TableHead>
              <TableHead scope="col">歌曲</TableHead>
              {showSongAlbum && <TableHead scope="col" className="hidden w-1/4 md:table-cell">专辑</TableHead>}
              {showSongQuality && <TableHead scope="col" className="hidden w-20 lg:table-cell">音质</TableHead>}
              {showSongDuration && <TableHead scope="col" className="hidden w-16 text-right sm:table-cell">时长</TableHead>}
              {showSongOperations && <TableHead scope="col" className={cn("text-right", trackActions ? "w-24" : "w-14")}>操作</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {displayed.map((track, index) => {
              const quality = disableAiAudio ? track.catalogNonAiQuality : track.catalogQuality
              return (
                <TableRow key={`${track.source}:${track.id}`}>
                  <TableCell className="text-center tabular-nums">{index + 1}</TableCell>
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-2">
                      <Cover url={track.source === "streaming" ? resolveStreamingArtwork(track) : track.cover} className="size-9 rounded-lg sm:size-10" />
                      <div className="grid min-w-0 flex-1 gap-0.5">
                        <button type="button" aria-label={`播放 ${track.title}`} className="min-h-6 truncate rounded-sm text-left text-base font-normal hover:underline focus-visible:outline-2 focus-visible:outline-ring" onClick={() => void play(track, visible)}>
                          <span>{label(track.title)}
                            {!!track.aliases?.length && <span className="ml-2 text-xs font-normal text-muted-foreground">{track.aliases.join(" / ")}</span>}
                          </span>
                        </button>
                        {showSongArtist && <div className="max-w-full truncate text-xs text-muted-foreground">
                          {track.artists.map((artist, index) => (
                            <span key={`${artist.id ?? artist.name}-${index}`}>
                              {index > 0 && " / "}
                              {artist.id && track.source !== "streaming"
                                ? <Link href={catalogHref("artist", artist.id)} className="hover:underline">{label(artist.name)}</Link>
                                : label(artist.name)}
                            </span>
                          ))}
                        </div>}
                      </div>
                    </div>
                  </TableCell>
                  {showSongAlbum && <TableCell className="hidden truncate md:table-cell">
                    {track.album?.id && track.source !== "streaming"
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
                      {trackActions ? trackActions(track) : <SongActions track={track} onRemoveFromPlaylist={onRemoveFromPlaylist} />}
                    </div>
                  </TableCell>}
                </TableRow>
              )
            })}
          </TableBody>
        </Table></div>}
        </>
      )}
      {visible.length > displayed.length && <div className="flex flex-col items-center gap-2">
        <p role="status">已显示 {displayed.length} / {visible.length} 首歌曲</p>
        <Button variant="outline" onClick={() => setDisplay({ keyword, count: displayed.length + pageSize })}>显示更多歌曲</Button>
      </div>}
    </div>
  )
}
