import { AlertCircleIcon, ArrowDownUpIcon, AudioLinesIcon, Disc3Icon, LocateFixedIcon, PlayIcon, SearchIcon } from "lucide-react"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { isQqPath, wyyHref } from "@/lib/music-platform"
import { cn } from "cn"
import { useIsMobile } from "@/hooks/use-mobile"

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { SkeletonLine } from "@/components/ui/skeleton-line"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { PlayerTrack } from "@/features/player/engine/player"
import { usePlayer } from "@/features/player/player-context"
import { songLevels, useCoverVisible, usePreferences, type CoverSection } from "@/features/settings/preferences"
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

export type { CatalogEntry, CatalogKind } from "./catalog-model"

export function Cover({ url, className }: { url?: string; className?: string }) {
  const [failedUrl, setFailedUrl] = useState<string>()
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-muted-foreground", className)}>
      {url && failedUrl !== url
        ? <img alt="" src={url} className="size-full object-cover" loading="lazy" decoding="async" onError={() => setFailedUrl(url)} />
        : <Disc3Icon className="size-1/3 opacity-40" aria-hidden />}
    </span>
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

const dateFormat = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" })

export function catalogGridClass(kind: CatalogKind) {
  return cn(
    "grid gap-3",
    kind === "video" ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" :
      "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6",
  )
}

const cardMetadataRows: Record<CatalogKind, number> = { playlist: 2, album: 2, artist: 0, video: 2, radio: 2 }

function CatalogCardLayout({ cover, title, metadata, metadataRows, children }: {
  cover?: ReactNode
  title: ReactNode
  metadata?: ReactNode
  metadataRows: number
  children?: ReactNode
}) {
  return <Card size="sm" className="h-full">
    {cover && <CardContent>{cover}</CardContent>}
    <CardHeader>
      <CardTitle className="h-[2lh] line-clamp-2 wrap-anywhere group-hover/card-link:underline">{title}</CardTitle>
      {(metadataRows > 0 || metadata) && <div className="flex flex-col gap-1"
        style={metadataRows > 0 ? { minHeight: `calc(${metadataRows} * 1.25rem + ${metadataRows - 1} * 0.25rem)` } : undefined}>
        {metadata}
      </div>}
    </CardHeader>
    {children && <CardContent>{children}</CardContent>}
  </Card>
}

export function CatalogCard({
  entry, kind, coverVisible = true, coverUrl = catalogCover(entry), detailHref = catalogHref(kind, entry.id), children,
}: {
  entry: CatalogEntry
  kind: CatalogKind
  coverVisible?: boolean
  coverUrl?: string
  detailHref?: string
  children?: ReactNode
}) {
  const pathname = usePathname() ?? "/"
  detailHref = wyyHref(detailHref, pathname)
  const byline = entry.artistName || entry.artists?.map(({ name }) => name).filter(Boolean).join(" / ") || entry.artist?.name ||
    entry.creator?.nickname || entry.creator?.name || entry.creator?.userName || entry.dj?.nickname
  const description = entry.description || entry.desc
  const videoDuration = kind === "video" ? entry.duration ?? entry.playTime : undefined
  const trackCount = entry.trackCount ?? entry.size
  const timestamp = kind === "album" && (entry.publishTime || entry.createTime)
  const albumDate = timestamp && Number.isFinite(new Date(timestamp).getTime()) ? dateFormat.format(timestamp) : undefined
  const metadata = [
    byline && <CardDescription key="byline" className="truncate">{byline}</CardDescription>,
    (kind === "album" || kind === "playlist") && (trackCount !== undefined || albumDate) &&
      <CardDescription key="tracks" className="truncate">
        {trackCount !== undefined && <span>{trackCount} 首</span>}
        {albumDate && <span className={trackCount !== undefined ? "ml-2" : undefined}>{albumDate}</span>}
      </CardDescription>,
    kind === "radio" && entry.programCount !== undefined && <CardDescription key="programs">{entry.programCount} 期</CardDescription>,
    videoDuration !== undefined && <CardDescription key="duration">时长 {formatTime(videoDuration / 1000)}</CardDescription>,
    entry.updateFrequency && <CardDescription key="frequency" className="truncate">{entry.updateFrequency}</CardDescription>,
    description && <CardDescription key="description" className="line-clamp-1" title={description}>{description}</CardDescription>,
  ].filter(Boolean)
  let target = detailHref
  if (kind === "video") {
    const url = new URL(detailHref, "https://music.local")
    url.searchParams.set("autoplay", "0")
    target = url.pathname + url.search + url.hash
  }
  return (
    <Link href={target} className="group/card-link block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" aria-label={entry.name}>
      <CatalogCardLayout metadataRows={cardMetadataRows[kind]} metadata={metadata.length > 0 ? metadata : undefined}
        title={<span title={entry.name}>{entry.name}</span>}
        cover={coverVisible ? kind === "artist"
          ? <ArtistAvatar url={coverUrl} className="aspect-square size-full h-auto rounded-md" />
          : <Cover url={coverUrl} className={kind === "video" ? "aspect-video" : "aspect-square"} />
          : undefined}>
        {children}
      </CatalogCardLayout>
    </Link>
  )
}

export function CatalogCardSkeleton({ kind, coverVisible = true, children }: {
  kind: CatalogKind
  coverVisible?: boolean
  children?: ReactNode
}) {
  return <CatalogCardLayout metadataRows={cardMetadataRows[kind]}
    cover={coverVisible && <Skeleton className={kind === "video" ? "aspect-video" : "aspect-square"} />}
    title={<SkeletonLine className="w-4/5" />}
    metadata={Array.from({ length: cardMetadataRows[kind] }, (_, index) =>
      <CardDescription key={index}><SkeletonLine className={index === 0 ? "w-3/5" : "w-2/5"} /></CardDescription>)}>
    {children}
  </CatalogCardLayout>
}

export function CatalogGrid<Entry extends CatalogEntry>({
  entries = [], kind, coverSection = kind, href, hideCover, id, loadingCount = 0,
}: {
  entries?: Entry[]
  kind: CatalogKind
  coverSection?: CoverSection
  href?: (entry: Entry) => string
  hideCover?: boolean
  id?: string
  loadingCount?: number
}) {
  const preferredCover = useCoverVisible(coverSection)
  const coverVisible = !(hideCover ?? !preferredCover)
  return (
    <>
      {loadingCount > 0 && <span className="sr-only" role="status">正在加载</span>}
      <ul id={id} className={catalogGridClass(kind)} aria-hidden={loadingCount > 0 || undefined}>
        {loadingCount > 0 ? Array.from({ length: loadingCount }, (_, index) => (
          <li key={index} className="min-w-0"><CatalogCardSkeleton kind={kind} coverVisible={coverVisible} /></li>
        )) : entries.map((entry) => (
          <li key={entry.id} className="min-w-0">
            <CatalogCard entry={entry} kind={kind} detailHref={href?.(entry)} coverVisible={coverVisible} />
          </li>
        ))}
      </ul>
    </>
  )
}

export function CatalogState({
  pending,
  fallback,
  error,
  empty,
  retry,
  children,
}: {
  error?: Error | null
  empty?: boolean
  retry?: () => unknown
  children: ReactNode
} & ({ pending?: never; fallback?: never } | { pending: boolean | undefined; fallback: ReactNode })) {
  if (pending) return fallback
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
    {track.mvId && <Badge variant="outline" render={<Link href={catalogHref("video", track.mvId, track.source)} aria-label={`观看 ${track.title} 的 MV`} />}>MV</Badge>}
  </>
}

const emptyCatalogTracks: PlayerTrack[] = []

export function CatalogTracks({
  tracks = emptyCatalogTracks,
  loading = false,
  streaming = false,
  showPlayAll = true,
  playAllInHeader = false,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  trackActions,
  songActionOptions,
  filterable = false,
  showFileSize = false,
  coverScope = "list",
  pageSize = 120,
}: {
  tracks?: PlayerTrack[]
  loading?: boolean
  streaming?: boolean
  showPlayAll?: boolean
  playAllInHeader?: boolean
  onAddToPlaylist?: TrackCallback
  onRemoveFromPlaylist?: TrackCallback
  trackActions?: (track: PlayerTrack, onPlay: () => void) => ReactNode
  songActionOptions?: (track: PlayerTrack) => SongActionOptions
  filterable?: boolean
  showFileSize?: boolean
  coverScope?: CoverSection
  pageSize?: number
}) {
  const { current, play } = usePlayer()
  const pathname = usePathname() ?? "/"
  const isMobile = useIsMobile()
  const { showSongAlbum, showSongArtist, showSongDuration, showSongOperations, showSongQuality, hideBracketedContent, disableAiAudio, hiddenCovers } = usePreferences()
  const [search, setSearch] = useState("")
  const [sortField, setSortField] = useState<TrackSortField>("default")
  const [sortOrder, setSortOrder] = useState<TrackSortOrder>("asc")
  const [displayedCount, setDisplayedCount] = useState(pageSize)
  const [locateRequest, setLocateRequest] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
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
  const showQuality = showSongQuality && !streaming && (!isQqPath(pathname) ||
    tracks.some((track) => disableAiAudio ? track.catalogNonAiQuality : track.catalogQuality))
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

  const renderAlbum = (track: PlayerTrack) => {
    if (!track.album) return null
    const name = label(track.album.name) || "未知专辑"
    return track.album.id && track.source !== "streaming"
      ? <Link href={wyyHref(catalogHref("album", track.album.id, track.source), pathname)} className="hover:underline">{name}</Link>
      : name
  }

  const trackCoverClass = "absolute start-0 top-1/2 size-9 -translate-y-1/2 sm:size-10"

  function nameCell(text: ReactNode) {
    return <div className={cn("relative flex min-w-0 items-center", showCover && "min-h-9 ps-11 sm:min-h-10 sm:ps-12")}>
      {showCover && loading && <Skeleton className={trackCoverClass} />}
      <div className="grid min-w-0 flex-1 gap-0.5">{text}</div>
    </div>
  }

  function renderRow(key: string, index: ReactNode, name: ReactNode, { album, quality, duration, fileSize, operations }: {
    album?: ReactNode; quality?: ReactNode; duration?: ReactNode; fileSize?: ReactNode; operations?: ReactNode
  }, className?: string) {
    return isMobile ? (
      <li key={key} className={cn("flex min-w-0 items-center gap-2 px-2 py-2", className)}>
        <div className="min-w-0 flex-1">{name}</div>
        {(showSongDuration || showFileSize) && <div className="min-w-8 text-right text-xs text-muted-foreground tabular-nums">
          {showSongDuration && <div>{duration}</div>}
          {showFileSize && <div>{fileSize}</div>}
        </div>}
        {operations && <div className="flex shrink-0 items-center gap-1">{operations}</div>}
      </li>
    ) : (
      <TableRow key={key} className={className}>
        <TableCell className="text-center tabular-nums">{index}</TableCell>
        <TableCell>{name}</TableCell>
        {showSongAlbum && <TableCell className="hidden truncate md:table-cell">{album}</TableCell>}
        {showQuality && <TableCell className="hidden lg:table-cell">{quality}</TableCell>}
        {showFileSize && <TableCell className="text-right text-muted-foreground tabular-nums">{fileSize}</TableCell>}
        {showSongDuration && <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">{duration}</TableCell>}
        {showSongOperations && <TableCell><div className="flex items-center justify-end gap-1">{operations}</div></TableCell>}
      </TableRow>
    )
  }

  const rowOccurrences = new Map<string, number>()
  const rows = loading ? Array.from({ length: 6 }, (_, index) => renderRow(
    String(index), <SkeletonLine className="mx-auto w-2" />, nameCell(<>
      <div className="text-base"><SkeletonLine className="w-3/5 max-w-48" /></div>
      {showSongArtist && <div className="text-xs"><SkeletonLine className="w-2/5 max-w-32" /></div>}
      {isMobile && showSongAlbum && <div className="text-xs"><SkeletonLine className="w-1/3 max-w-24" /></div>}
    </>), {
      album: <SkeletonLine className="w-3/5" />, quality: <SkeletonLine className="w-8" />,
      duration: <SkeletonLine className="ml-auto w-8" />, fileSize: <SkeletonLine className="ml-auto w-8" />,
      operations: showSongOperations && <Skeleton className={cn("h-7 shrink-0", trackActions && !streaming ? "w-14" : "w-7")} />,
    },
  )) : displayed.map((track, index) => {
    const identity = trackKey(track)
    const occurrence = rowOccurrences.get(identity) ?? 0
    rowOccurrences.set(identity, occurrence + 1)
    const key = `${identity}:${occurrence}`
    const isCurrent = index === currentIndex
    const quality = disableAiAudio ? track.catalogNonAiQuality : track.catalogQuality
    const qualityBadge = showQuality && quality && (
      <Badge variant="secondary" className="h-auto min-h-5 max-w-full whitespace-normal wrap-anywhere text-balance text-center">
        {songLevels.find(({ value }) => value === quality)?.label ?? quality}
      </Badge>
    )
    const onPlay = () => { void play(track, visible) }
    const options = { onAddToPlaylist, onRemoveFromPlaylist, ...songActionOptions?.(track) }
    const operations = showSongOperations && (trackActions
      ? trackActions(track, onPlay)
      : <SongActions track={track} {...options} onPlay={onPlay} />)
    const trackName = nameCell(<>
      <div className="flex min-w-0 items-start gap-1">
        <button type="button" aria-label={`播放 ${track.title}`} aria-current={isCurrent || undefined}
          className="min-h-6 min-w-0 rounded-sm text-left text-base font-normal hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          onClick={onPlay}>
          {showCover && <Cover url={track.source === "streaming" ? resolveStreamingArtwork(track) : track.cover} className={trackCoverClass} />}
          <span className="block truncate">
            {label(track.title) || "未知曲目"}
            {!hideBracketedContent && !!track.aliases?.length && <span className="ml-2 text-xs text-muted-foreground">({track.aliases.join(" / ")})</span>}
          </span>
        </button>
        <div className="flex max-w-[calc(100%-1.25rem)] shrink-0 flex-wrap items-center gap-1 py-0.5 empty:hidden max-sm:gap-x-0.5 max-sm:*:px-0.5 sm:max-w-[calc(100%-2rem)]">
          <CatalogTrackTags track={track} />
        </div>
      </div>
      {showSongArtist && <div className="min-h-4 truncate text-xs text-muted-foreground">
        {track.artists.map((artist, artistIndex) => (
          <span key={`${artist.id ?? artist.name}-${artistIndex}`}>
            {artistIndex > 0 && " / "}
            {artist.id && track.source !== "streaming"
              ? <Link href={wyyHref(catalogHref("artist", artist.id, track.source), pathname)} className="hover:underline">{label(artist.name)}</Link>
              : label(artist.name)}
          </span>
        ))}
      </div>}
      {isMobile && showSongAlbum && <p className="min-h-4 truncate text-xs text-muted-foreground">{renderAlbum(track)}</p>}
      {isMobile && qualityBadge}
    </>)
    const duration = track.duration !== undefined && formatTime(track.duration)
    const fileSize = track.fileSize !== undefined && formatTrackFileSize(track.fileSize)
    const row = renderRow(key, index + 1, trackName, {
      album: renderAlbum(track), quality: qualityBadge, duration, fileSize, operations,
    }, isCurrent ? "bg-muted/50" : undefined)
    return showSongOperations
      ? <SongContextMenu key={key} trigger={row}>
        <SongActions track={track} {...options} onPlay={onPlay} contextMenu />
      </SongContextMenu>
      : row
  })

  return (
    <div ref={listRef} className="flex min-w-0 flex-col gap-3" aria-busy={loading || undefined}>
      {loading && <span role="status" className="sr-only">正在加载歌曲</span>}
      <div role="toolbar" aria-label="歌曲列表操作" className="flex min-w-0 flex-wrap items-center gap-2 py-1">
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {showPlayAll && (!playAllInHeader || keyword || activeField !== "default") &&
            <Button disabled={!first} onClick={() => { if (first) void play(first, visible) }}>
              <PlayIcon data-icon="inline-start" />{playAllInHeader ? "播放当前列表" : "播放全部"}
            </Button>}
          {(loading ? !streaming : first && first.source !== "streaming") && showSongOperations &&
            <BatchSongActions tracks={visible} onAddToPlaylist={onAddToPlaylist} onRemoveFromPlaylist={onRemoveFromPlaylist} />}
        </div>
        <div className={cn("ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 empty:hidden",
          filterable && "flex-1 basis-52 sm:flex-none")}>
          {filterable && (
            <InputGroup className="min-w-24 flex-1 sm:w-48">
              <InputGroupAddon><SearchIcon /></InputGroupAddon>
              <InputGroupInput type="search" aria-label="筛选当前列表"
                placeholder="筛选当前列表" disabled={loading} value={search} onChange={(event) => updateSearch(event.currentTarget.value)} />
            </InputGroup>
          )}
          {(loading || tracks.length > 1) && <DropdownMenu>
            <DropdownMenuTrigger disabled={loading} render={<Button variant="outline" />}>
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
      {!first && !loading ? <Empty><EmptyHeader><EmptyTitle>{keyword ? "没有匹配的歌曲" : "暂无歌曲"}</EmptyTitle></EmptyHeader>{keyword && <EmptyContent><Button variant="outline" onClick={() => updateSearch("")}>清除筛选</Button></EmptyContent>}</Empty> : (
        isMobile ? <ul aria-label="歌曲" aria-hidden={loading || undefined} className="flex flex-col divide-y overflow-hidden rounded-lg border">{rows}</ul> : (
          <Table className="table-fixed" aria-label="歌曲" aria-hidden={loading || undefined}>
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className="w-10 text-center"><span aria-label="序号">#</span></TableHead>
                <TableHead scope="col">歌曲</TableHead>
                {showSongAlbum && <TableHead scope="col" className="hidden w-1/4 md:table-cell">专辑</TableHead>}
                {showQuality && <TableHead scope="col" className="hidden w-40 lg:table-cell">音质</TableHead>}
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
    </div>
  )
}
