import { AlertCircleIcon, ArrowDownUpIcon, ArrowUpIcon, AudioLinesIcon, Disc3Icon, HeadphonesIcon, LocateFixedIcon, PauseIcon, PlayIcon, SearchIcon } from "lucide-react"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "cn"
import { useIsMobile } from "@/hooks/use-mobile"

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { PlayerTrack } from "@/features/player/engine/player"
import { usePlayer } from "@/features/player/player-context"
import { songLevels, useCoverVisible, usePreferences, type CoverSection } from "@/features/settings/preferences"
import { CategoryNavigation } from "@/features/shell/category-navigation"
import { BatchSongActions, SongActions } from "@/features/song-actions"
import { SongContextMenu, type SongActionOptions, type TrackCallback } from "@/features/song-actions/song-actions"
import { resolveStreamingArtwork } from "@/features/streaming/servers"
import { formatTime } from "@/features/now-playing/track-text"
import { trackKey } from "@/features/song-actions/song-action-data"
import { useSongActionPreferences } from "@/features/song-actions/song-action-preferences"
import { catalogCover, catalogHref, type CatalogEntry, type CatalogKind } from "./catalog-model"
import {
  availableTrackSortFields, createTrackSearch, filterCatalogTracks, formatTrackFileSize,
  sortCatalogTracks, trackListLabel, trackSortFields, type TrackSortField, type TrackSortOrder,
} from "./catalog-track-list"
import { ResourceActions } from "./resource-actions"
import { useResourcePlayback } from "./resource-playback"

export type { CatalogEntry, CatalogKind } from "./catalog-model"

export function Cover({ url, className }: { url?: string; className?: string }) {
  const [failedUrl, setFailedUrl] = useState<string>()
  return (
    <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-muted-foreground", className)}>
      {url && failedUrl !== url
        ? <img alt="" src={url} className="size-full object-cover" loading="lazy" decoding="async" onError={() => setFailedUrl(url)} />
        : <Disc3Icon className="size-1/3 opacity-40" aria-hidden />}
    </div>
  )
}

export function ArtistAvatar({ url, className }: { url?: string; className?: string }) {
  return (
    <Avatar className={cn("rounded-lg", className)}>
      <AvatarImage src={url} alt="" loading="lazy" />
      <AvatarFallback><AudioLinesIcon aria-hidden /></AvatarFallback>
    </Avatar>
  )
}

const countFormat = new Intl.NumberFormat("zh-CN", { notation: "compact" })
const dateFormat = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" })

export function catalogGridClass(kind: CatalogKind) {
  return cn(
    "grid gap-3",
    kind === "video" ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" :
      "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6",
  )
}

export function CatalogCard({
  entry, kind, coverVisible, detailHref = catalogHref(kind, entry.id), recommendation = false,
}: {
  entry: CatalogEntry
  kind: CatalogKind
  coverVisible: boolean
  detailHref?: string
  recommendation?: boolean
}) {
  const byline = entry.artistName || entry.artists?.map(({ name }) => name).filter(Boolean).join(" / ") || entry.artist?.name ||
    entry.creator?.nickname || entry.creator?.name || entry.creator?.userName || entry.dj?.nickname
  const description = entry.description || entry.desc
  const count = entry.playCount
  const videoDuration = kind === "video" ? entry.duration ?? entry.playTime : undefined
  const trackCount = entry.trackCount ?? entry.size
  const timestamp = kind === "album" && (entry.publishTime || entry.createTime)
  const albumDate = timestamp && Number.isFinite(new Date(timestamp).getTime()) ? dateFormat.format(timestamp) : undefined
  return (
    <Link href={detailHref} className={cn("block h-full", recommendation && "group/recommendation rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring")} aria-label={entry.name}>
      <Card size="sm" className="h-full">
        {coverVisible && <CardContent>
          {kind === "artist"
            ? <ArtistAvatar url={catalogCover(entry)}
              className={recommendation ? "aspect-square size-full h-auto rounded-md" : "mx-auto size-20"} />
            : <Cover url={catalogCover(entry)} className={kind === "video" ? "aspect-video" : "aspect-square"} />}
        </CardContent>}
        <CardHeader className={cn(!recommendation && !coverVisible && "pr-16")}>
          <CardTitle className={recommendation ? "line-clamp-2 wrap-anywhere group-hover/recommendation:underline" : "truncate"}>
            <span title={entry.name}>{entry.name}</span>
          </CardTitle>
          {byline && <CardDescription className="truncate">{byline}</CardDescription>}
          {entry.updateFrequency && <CardDescription className="truncate">{entry.updateFrequency}</CardDescription>}
          {description && <CardDescription className="line-clamp-1" title={description}>{description}</CardDescription>}
          {(kind === "album" || (recommendation && kind === "playlist")) && (trackCount !== undefined || albumDate) &&
            <CardDescription className="flex flex-wrap gap-x-2">
              {trackCount !== undefined && <span>{trackCount} 首</span>}
              {albumDate && <span>{albumDate}</span>}
            </CardDescription>}
          {kind === "radio" && entry.programCount !== undefined && <CardDescription>{entry.programCount} 期</CardDescription>}
          {videoDuration !== undefined && <CardDescription>时长 {formatTime(videoDuration / 1000)}</CardDescription>}
          {!recommendation && kind !== "album" && count !== undefined && <CardDescription className="flex items-center gap-1" title={`播放 ${count}`}>
            <HeadphonesIcon className="size-3" aria-hidden />{countFormat.format(count)} 次播放
          </CardDescription>}
        </CardHeader>
      </Card>
    </Link>
  )
}

export function CatalogGrid({
  entries, kind, coverSection = kind, href, hideCover,
}: {
  entries: CatalogEntry[]
  kind: CatalogKind
  coverSection?: CoverSection
  href?: (entry: CatalogEntry) => string
  hideCover?: boolean
}) {
  const { loading, play, restoring, isPlaying } = useResourcePlayback(kind)
  const preferredCover = useCoverVisible(coverSection)
  const coverVisible = !(hideCover ?? !preferredCover)
  const playable = kind === "playlist" || kind === "album" || kind === "radio"
  return (
    <ul className={catalogGridClass(kind)}>
      {entries.map((entry) => {
        const id = String(entry.id)
        const detailHref = href?.(entry) ?? catalogHref(kind, id)
        const resourceKind = kind === "video" && new URLSearchParams(detailHref.split("?")[1]).get("type") === "mv" ? "mv" : kind
        const playing = isPlaying(id)
        const pending = loading === id
        const playLabel = playing ? "暂停" : "播放"

        return (
          <li key={entry.id} className="relative min-w-0">
            <ResourceActions kind={resourceKind} id={id} name={entry.name} href={detailHref}
              playLabel={playLabel} onPlay={playable && !pending && !restoring ? () => void play(id) : undefined}>
              <CatalogCard entry={entry} kind={kind} detailHref={detailHref} coverVisible={coverVisible} />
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

function CatalogTrackTags({ track }: { track: PlayerTrack }) {
  const tags = useSongActionPreferences((state) => state.tags)
  return <>
    {tags.original !== false && track.originCoverType === 1 && <Badge variant="outline">原唱</Badge>}
    {tags.original !== false && track.originCoverType === 2 && <Badge variant="outline">翻唱</Badge>}
    {tags.privilege !== false && track.fee === 1 && <Badge variant="outline">VIP</Badge>}
    {tags.privilege !== false && track.fee === 4 && <Badge variant="outline">EP</Badge>}
    {tags.privilege !== false && track.cloud && <Badge variant="outline">云盘</Badge>}
    {tags.explicit !== false && track.explicit && <Badge variant="outline" title="显式内容">E</Badge>}
    {track.mvId && <Badge variant="outline" render={<Link href={catalogHref("video", track.mvId)} aria-label={`观看 ${track.title} 的 MV`} />}>MV</Badge>}
  </>
}

export function CatalogTracks({
  tracks,
  showPlayAll = true,
  playAllInHeader = false,
  onRemoveFromPlaylist,
  trackActions,
  songActionOptions,
  filterable = false,
  showFileSize = false,
  coverScope = "list",
  pageSize = 120,
}: {
  tracks: PlayerTrack[]
  showPlayAll?: boolean
  playAllInHeader?: boolean
  onRemoveFromPlaylist?: TrackCallback
  trackActions?: (track: PlayerTrack, onPlay: () => void) => ReactNode
  songActionOptions?: (track: PlayerTrack) => SongActionOptions
  filterable?: boolean
  showFileSize?: boolean
  coverScope?: CoverSection
  pageSize?: number
}) {
  const { current, play } = usePlayer()
  const isMobile = useIsMobile()
  const { showSongAlbum, showSongArtist, showSongDuration, showSongOperations, showSongQuality, hideBracketedContent, disableAiAudio, hiddenCovers } = usePreferences()
  const [search, setSearch] = useState("")
  const [sortField, setSortField] = useState<TrackSortField>("default")
  const [sortOrder, setSortOrder] = useState<TrackSortOrder>("asc")
  const [displayedCount, setDisplayedCount] = useState(pageSize)
  const [locateRequest, setLocateRequest] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const sortFields = useMemo(() => availableTrackSortFields(tracks), [tracks])
  const activeField = sortFields.includes(sortField) ? sortField : "default"
  const sorted = useMemo(() => sortCatalogTracks(tracks, activeField, sortOrder), [tracks, activeField, sortOrder])
  const searchIndex = useMemo(() => filterable ? createTrackSearch(tracks) : undefined, [filterable, tracks])
  const keyword = search.trim()
  const visible = useMemo(() => searchIndex ? filterCatalogTracks(sorted, searchIndex, keyword) : sorted,
    [searchIndex, sorted, keyword])
  const displayed = visible.slice(0, displayedCount)
  const first = visible[0]
  const currentKey = current && trackKey(current)
  const findCurrent = (rows: PlayerTrack[]) => rows.findIndex((track) => trackKey(track) === currentKey)
  const currentIndex = findCurrent(visible)
  const canLocate = currentIndex !== -1 || (Boolean(keyword) && findCurrent(sorted) !== -1)
  const showCover = !hiddenCovers?.includes("list") && !hiddenCovers?.includes(coverScope)
  const label = (value: string) => trackListLabel(value, hideBracketedContent)

  useEffect(() => {
    if (!locateRequest) return
    const button = listRef.current?.querySelector<HTMLElement>('[aria-current="true"]')
    button?.scrollIntoView?.({ block: "center" })
    button?.focus({ preventScroll: true })
  }, [locateRequest])

  function updateSearch(value: string) {
    setSearch(value)
    setDisplayedCount(pageSize)
  }

  function locateCurrent() {
    const position = currentIndex === -1 ? findCurrent(sorted) : currentIndex
    if (position === -1) return
    if (currentIndex === -1) setSearch("")
    setDisplayedCount(Math.max(displayedCount, Math.ceil((position + 1) / pageSize) * pageSize))
    setLocateRequest((request) => request + 1)
  }

  function backToTop() {
    toolbarRef.current?.scrollIntoView?.({ block: "start" })
    toolbarRef.current?.focus({ preventScroll: true })
  }

  const renderAlbum = (track: PlayerTrack) => {
    if (!track.album) return null
    const name = label(track.album.name) || "未知专辑"
    return track.album.id && track.source !== "streaming"
      ? <Link href={catalogHref("album", track.album.id)} className="hover:underline">{name}</Link>
      : name
  }

  const rowOccurrences = new Map<string, number>()
  const rows = displayed.map((track, index) => {
    const identity = trackKey(track)
    const occurrence = rowOccurrences.get(identity) ?? 0
    rowOccurrences.set(identity, occurrence + 1)
    const key = `${identity}:${occurrence}`
    const isCurrent = index === currentIndex
    const quality = disableAiAudio ? track.catalogNonAiQuality : track.catalogQuality
    const qualityBadge = showSongQuality && quality && <Badge variant="secondary">{songLevels.find(({ value }) => value === quality)?.label ?? quality}</Badge>
    const onPlay = () => { void play(track, visible) }
    const options = { onRemoveFromPlaylist, ...songActionOptions?.(track) }
    const operations = showSongOperations && (trackActions
      ? trackActions(track, onPlay)
      : <SongActions track={track} {...options} onPlay={onPlay} />)
    const trackName = (
      <div className="flex min-w-0 items-center gap-2">
        {showCover && <Cover url={track.source === "streaming" ? resolveStreamingArtwork(track) : track.cover} className="size-9 sm:size-10" />}
        <div className="grid min-w-0 flex-1 gap-0.5">
          <div className="flex min-w-0 items-start gap-1">
            <button type="button" aria-label={`播放 ${track.title}`} aria-current={isCurrent || undefined}
              className="min-h-6 min-w-0 truncate rounded-sm text-left text-base font-normal hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              onClick={onPlay}>
              {label(track.title) || "未知曲目"}
              {!hideBracketedContent && !!track.aliases?.length && <span className="ml-2 text-xs text-muted-foreground">({track.aliases.join(" / ")})</span>}
            </button>
            <div className="flex max-w-[calc(100%-2rem)] shrink-0 flex-wrap items-center gap-1 py-0.5 empty:hidden max-sm:gap-x-0.5 max-sm:*:px-0.5">
              <CatalogTrackTags track={track} />
              {isMobile && qualityBadge}
            </div>
          </div>
          {showSongArtist && !!track.artists.length && <div className="truncate text-xs text-muted-foreground">
            {track.artists.map((artist, artistIndex) => (
              <span key={`${artist.id ?? artist.name}-${artistIndex}`}>
                {artistIndex > 0 && " / "}
                {artist.id && track.source !== "streaming"
                  ? <Link href={catalogHref("artist", artist.id)} className="hover:underline">{label(artist.name)}</Link>
                  : label(artist.name)}
              </span>
            ))}
          </div>}
          {isMobile && showSongAlbum && track.album && <p className="truncate text-xs text-muted-foreground">{renderAlbum(track)}</p>}
        </div>
      </div>
    )
    const duration = track.duration !== undefined && formatTime(track.duration)
    const fileSize = track.fileSize !== undefined && formatTrackFileSize(track.fileSize)
    const rowClassName = isCurrent ? "bg-muted/50" : undefined
    const row = isMobile ? (
      <li key={key} className={cn("flex min-w-0 items-center gap-2 px-2 py-2", rowClassName)}>
        <div className="min-w-0 flex-1">{trackName}</div>
        {(showSongDuration || showFileSize) && <div className="text-right text-xs text-muted-foreground tabular-nums">
          {showSongDuration && <div>{duration}</div>}
          {showFileSize && <div>{fileSize}</div>}
        </div>}
        {operations && <div className="flex shrink-0 items-center gap-1">{operations}</div>}
      </li>
    ) : (
      <TableRow key={key} className={rowClassName}>
        <TableCell className="text-center tabular-nums">{index + 1}</TableCell>
        <TableCell>{trackName}</TableCell>
        {showSongAlbum && <TableCell className="hidden truncate md:table-cell">{renderAlbum(track)}</TableCell>}
        {showSongQuality && <TableCell className="hidden lg:table-cell">{qualityBadge}</TableCell>}
        {showFileSize && <TableCell className="text-right text-muted-foreground tabular-nums">{fileSize}</TableCell>}
        {showSongDuration && <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">{duration}</TableCell>}
        {showSongOperations && <TableCell><div className="flex items-center justify-end gap-1">{operations}</div></TableCell>}
      </TableRow>
    )
    return showSongOperations
      ? <SongContextMenu key={key} trigger={row}>
        <SongActions track={track} {...options} onPlay={onPlay} contextMenu />
      </SongContextMenu>
      : row
  })

  return (
    <div ref={listRef} className="flex min-w-0 flex-col gap-3">
      <div ref={toolbarRef} tabIndex={-1} role="toolbar" aria-label="歌曲列表操作" className="flex min-w-0 flex-wrap items-center gap-2 py-1">
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {showPlayAll && (!playAllInHeader || keyword || activeField !== "default") &&
            <Button disabled={!first} onClick={() => { if (first) void play(first, visible) }}>
              <PlayIcon data-icon="inline-start" />{playAllInHeader ? "播放当前列表" : "播放全部"}
            </Button>}
          {first && showSongOperations && first.source !== "streaming" && <BatchSongActions tracks={visible} onRemoveFromPlaylist={onRemoveFromPlaylist} />}
        </div>
        <div className={cn("ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 empty:hidden",
          filterable && "flex-1 basis-52 sm:flex-none")}>
          {filterable && (
            <InputGroup className="min-w-24 flex-1 sm:w-48">
              <InputGroupAddon><SearchIcon /></InputGroupAddon>
              <InputGroupInput type="search" aria-label="筛选当前列表"
                placeholder="筛选当前列表" value={search} onChange={(event) => updateSearch(event.currentTarget.value)} />
            </InputGroup>
          )}
          {tracks.length > 1 && <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" />}>
              <ArrowDownUpIcon data-icon="inline-start" />排序{activeField !== "default" && `：${trackSortFields[activeField]}`}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup aria-label="排序字段" value={activeField} onValueChange={(value) => {
                setSortField(value as TrackSortField)
                setDisplayedCount(pageSize)
              }}>
                {sortFields.map((field) => <DropdownMenuRadioItem key={field} value={field} closeOnClick>{trackSortFields[field]}</DropdownMenuRadioItem>)}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup aria-label="排序方向" value={sortOrder} onValueChange={(value) => {
                setSortOrder(value as TrackSortOrder)
                setDisplayedCount(pageSize)
              }}>
                <DropdownMenuRadioItem value="asc" closeOnClick>升序</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="desc" closeOnClick>降序</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>}
          {canLocate && <Button variant="outline" size="icon" aria-label="定位当前歌曲" title="定位当前歌曲" onClick={locateCurrent}><LocateFixedIcon /></Button>}
        </div>
      </div>
      {!first ? <Empty><EmptyHeader><EmptyTitle>{keyword ? "没有匹配的歌曲" : "暂无歌曲"}</EmptyTitle></EmptyHeader>{keyword && <EmptyContent><Button variant="outline" onClick={() => updateSearch("")}>清除筛选</Button></EmptyContent>}</Empty> : (
        isMobile ? <ul aria-label="歌曲" className="flex flex-col divide-y overflow-hidden rounded-lg border">{rows}</ul> : (
          <Table className="table-fixed" aria-label="歌曲">
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className="w-10 text-center"><span aria-label="序号">#</span></TableHead>
                <TableHead scope="col">歌曲</TableHead>
                {showSongAlbum && <TableHead scope="col" className="hidden w-1/4 md:table-cell">专辑</TableHead>}
                {showSongQuality && <TableHead scope="col" className="hidden w-20 lg:table-cell">音质</TableHead>}
                {showFileSize && <TableHead scope="col" className="w-24 text-right">大小</TableHead>}
                {showSongDuration && <TableHead scope="col" className="hidden w-16 text-right sm:table-cell">时长</TableHead>}
                {showSongOperations && <TableHead scope="col" className={cn("text-right", trackActions ? "w-24" : "w-14")}>操作</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>{rows}</TableBody>
          </Table>
        )
      )}
      {visible.length > displayed.length && <div className="flex flex-col items-center gap-2">
        <p role="status">已显示 {displayed.length} / {visible.length} 首歌曲</p>
        <Button variant="outline" onClick={() => setDisplayedCount(displayed.length + pageSize)}>显示更多歌曲</Button>
      </div>}
      {displayed.length > 1 && <div className="sticky bottom-2 z-10 self-end">
        <Button variant="outline" onClick={backToTop}><ArrowUpIcon data-icon="inline-start" />返回顶部</Button>
      </div>}
    </div>
  )
}
