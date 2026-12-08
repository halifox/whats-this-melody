"use client"

import Link from "next/link"
import type { ReactNode } from "react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useSearchParams } from "next/navigation"
import { Button, buttonVariants } from "@/components/ui/button"
import { LoadingStatus } from "@/components/ui/loading-status"
import { CatalogGrid, CatalogState, CatalogTracks, type CatalogKind } from "@/features/catalog/catalog-content"
import { LoadMore } from "@/features/catalog/catalog-pagination"
import { PageHeader } from "@/features/shell/page-header"
import { CatalogNavigation } from "@/features/shell/catalog-navigation"
import { field, qqDetailPath, qqEntries, qqEntry, qqRequest, qqTracks, record, rows } from "./qq-api"
import { QqAccount } from "./qq-account"
import { QqCloud, QqLibrary, QqPrivateTracks, QqSubscription, QqTrackActions } from "./qq-library"
import { PlaylistDetailHeader } from "@/features/catalog/playlist-detail-header"
import { ResourceActions } from "@/features/catalog/resource-actions"
import { EnqueuePlaylistButton, ResourceHeader, ResourceHeaderSkeleton, ResourceSongSections } from "@/features/catalog/resource-header"
import { VideoDetail } from "@/features/media/video"
import { useCoverVisible } from "@/features/settings/preferences"
import { RelatedCatalogResults, type RelatedMatch } from "@/features/catalog/search-page"
import { pageTitles } from "@/lib/page-titles"
import { cn } from "@/lib/utils"
import { QqArtists, QqHome, QqMvs, QqNewMusic, QqPlaylists, QqToplists } from "./qq-discovery"
import { QqComments } from "./qq-comments"
import { QqPlaylistPage } from "./qq-playlist-page"
import { QqFmPage } from "./qq-fm"

type Params = Parameters<typeof qqRequest>[1]
type CollectionKind = CatalogKind | "songs" | "toplist"
const searchSections = { songs: "单曲", playlists: "歌单", albums: "专辑", artists: "歌手" }
const artistSections = { songs: "歌曲", albums: "专辑", mvs: "MV" }
const searchTypes = {
  songs: ["song", "songs"], playlists: ["playlist", "playlist"], albums: ["album", "album"], artists: ["singer", "artist"],
} as const

function useQqData(path: string, params?: Params, enabled = true) {
  return useQuery({
    queryKey: ["qq", path, params], queryFn: ({ signal }) => qqRequest(path, params, signal), enabled, retry: false,
  })
}

function QqResults({ kind, items, pending }: { kind: CollectionKind; items: unknown; pending?: boolean }) {
  if (kind === "songs") {
    const tracks = qqTracks(items)
    return <CatalogState empty={!pending && !tracks.length}>
      <CatalogTracks loading={pending} tracks={tracks} filterable={tracks.length > 15}
        trackActions={(track, onPlay) => <QqTrackActions track={track} onPlay={onPlay} />} />
    </CatalogState>
  }
  const cardKind = kind === "toplist" ? "playlist" : kind
  const entries = qqEntries(cardKind, items)
  return <CatalogState empty={!pending && !entries.length}>
    <CatalogGrid kind={cardKind} entries={entries} loadingCount={pending ? 6 : 0} href={(item) => qqDetailPath(kind, item.id)} />
  </CatalogState>
}

function QqSearch({ section }: { section: keyof typeof searchSections }) {
  const keyword = (useSearchParams().get("keyword") ?? "").trim().slice(0, 60)
  const [type, kind] = searchTypes[section]
  const hot = useQqData("search/hot", undefined, !keyword)
  const search = useInfiniteQuery({
    queryKey: ["qq", "search", type, keyword], enabled: Boolean(keyword), initialPageParam: 1, retry: false,
    queryFn: ({ signal, pageParam }) => qqRequest("search", { keyword, type, page: pageParam, limit: 20 }, signal),
    getNextPageParam: (last, _pages, page) => last.more === true && rows(last.items).length ? page + 1 : undefined,
  })
  const related = useQuery({
    queryKey: ["qq", "related-search", keyword], enabled: Boolean(keyword) && section === "songs", retry: false,
    queryFn: async ({ signal }): Promise<RelatedMatch[]> => {
      const kinds = [["singer", "artist", "歌手"], ["album", "album", "专辑"]] as const
      const results = await Promise.allSettled(kinds.map(([type]) => qqRequest("search", { keyword, type, page: 1, limit: 2 }, signal)))
      return results.flatMap((result, index) => {
        if (result.status !== "fulfilled") return []
        const [, kind, description] = kinds[index]
        return qqEntries(kind, result.value.items).slice(0, 2).map((entry) => ({
          entry, kind, description, href: qqDetailPath(kind, entry.id),
        }))
      })
    },
  })
  const params = new URLSearchParams(keyword ? { keyword } : {})
  const hotWords = rows(hot.data?.items ?? hot.data?.hotkeys ?? hot.data?.keywords)
    .map((entry) => field(entry.keyword, entry.searchWord, entry.query, entry.name)).filter(Boolean)
  const total = search.data?.pages[0]?.total
  return <div className="flex flex-col gap-5">
    <PageHeader title={keyword ? `搜索「${keyword}」` : "搜索 QQ 音乐"} description={keyword &&
      <span className="min-h-5">{typeof total === "number" && `共 ${total.toLocaleString()} 个结果`}</span>} />
    {keyword ? <>
      <CatalogNavigation root="/qq/search" tabs={searchSections} active={section} query={params} />
      <div className={cn("grid items-start gap-5", section === "songs" && "xl:grid-cols-[minmax(0,1fr)_16rem]")}>
        <div className="flex min-w-0 flex-col gap-4">
          <CatalogState error={search.data ? undefined : search.error} retry={search.refetch}>
            <QqResults kind={kind} items={search.data?.pages.flatMap((result) => rows(result.items))} pending={search.isPending} />
            <LoadMore more={search.hasNextPage} busy={search.isFetchingNextPage} failed={search.isFetchNextPageError} load={search.fetchNextPage} />
          </CatalogState>
        </div>
        {section === "songs" && <RelatedCatalogResults pending={related.isPending} matches={related.data ?? []} />}
      </div>
    </> : <CatalogState pending={hot.isPending} fallback={<LoadingStatus label="正在加载热搜" />} error={hot.error} retry={hot.refetch} empty={!hotWords.length}>
      <div className="flex flex-wrap gap-2">{[...new Set(hotWords)].map((word) =>
        <Link className={buttonVariants({ variant: "outline" })} key={word} href={`/qq/search/songs?${new URLSearchParams({ keyword: word })}`}>{word}</Link>
      )}</div>
    </CatalogState>}
  </div>
}

function More({ available, busy, load }: { available: boolean; busy: boolean; load: () => unknown }) {
  return available && <Button className="self-center" variant="outline" disabled={busy} onClick={() => void load()}>
    {busy ? "加载中" : "加载更多"}
  </Button>
}

function PagedResults({ path, params, dataKey, kind, paging = "offset" }: {
  path: string; params?: Params; dataKey: string; kind: CollectionKind; paging?: "page" | "offset"
}) {
  const listing = useInfiniteQuery({
    queryKey: ["qq", "listing", path, params, paging], initialPageParam: paging === "page" ? 1 : 0, retry: false,
    queryFn: ({ signal, pageParam }) => qqRequest(path, { ...params, [paging]: pageParam, limit: 20 }, signal),
    getNextPageParam: (last, _pages, page) => last.more === true && rows(last[dataKey]).length
      ? page + (paging === "page" ? 1 : rows(last[dataKey]).length) : undefined,
  })
  return <>
    <CatalogState error={listing.data ? undefined : listing.error} retry={listing.refetch}>
      <QqResults kind={kind} items={listing.data?.pages.flatMap((result) => rows(result[dataKey]))} pending={listing.isPending} />
    </CatalogState>
    <More available={listing.hasNextPage} busy={listing.isFetchingNextPage} load={listing.fetchNextPage} />
    {listing.data && listing.isFetchNextPageError && <p role="alert">未能加载下一页，可以重试。</p>}
  </>
}

function Resource({ title, description, children, actions }: {
  title: string; description?: string; children: ReactNode; actions?: ReactNode
}) {
  return <div className="flex flex-col gap-4">
    <PageHeader title={title} description={description} actions={actions} />
    {children}
  </div>
}

function QqDetail({ kind, id }: { kind: "album" | "artist" | "toplist"; id: string }) {
  const request: Record<typeof kind, [string, Params]> = {
    album: ["getAlbumInfo", { albummid: id }],
    artist: ["singer/detail", { mid: id }],
    toplist: ["recommend/toplist", { id, limit: 100 }],
  }
  const [path, params] = request[kind]
  const query = useQqData(path, params, kind !== "toplist")
  const ranking = useInfiniteQuery({
    queryKey: ["qq", "ranking", id], enabled: kind === "toplist", initialPageParam: 0, retry: false,
    queryFn: ({ signal, pageParam }) => qqRequest("recommend/toplist", { id, offset: pageParam, limit: 100 }, signal),
    getNextPageParam: (last, _pages, offset) => last.more === true && rows(last.songs).length ? offset + rows(last.songs).length : undefined,
  })
  const showCover = useCoverVisible(kind === "artist" ? "artistDetail" : "list")
  const view = useSearchParams()
  const tab = view.get("tab")
  const artistTab = tab === "albums" || tab === "mvs" ? tab : "songs"
  const artistAlbums = useInfiniteQuery({
    queryKey: ["qq", "artist-albums", id], enabled: kind === "artist" && artistTab === "albums", initialPageParam: 0, retry: false,
    queryFn: async ({ signal, pageParam }) => {
      const result = await qqRequest("getSingerAlbum", { singermid: id, limit: 20, page: pageParam }, signal)
      const data = record(record(record(result.response).singer).data)
      const items = rows(data.albumList)
      return { items, more: pageParam + items.length < Number(data.total) }
    },
    getNextPageParam: (last, _pages, offset) => last.more && last.items.length ? offset + last.items.length : undefined,
  })
  const response = record(query.data?.response)
  const album = record(response.data)
  const entry = kind === "album" ? album : record(kind === "artist" ? query.data?.singer : ranking.data?.pages[0]?.toplist)
  const meta = qqEntry(kind === "toplist" ? "playlist" : kind, { ...entry, id })
  const title = meta?.name || field(entry.title, entry.name) || ({ album: "专辑", artist: "歌手", toplist: "排行榜" }[kind])
  const description = field(entry.desc, entry.description, entry.intro).replace(/<br\s*\/?>/gi, "\n")
  const albumCommentId = field(album.id, album.albumId, album.albumid)
  const songs = qqTracks(kind === "album" ? album.list : ranking.data?.pages.flatMap((page) => rows(page.songs)))
  const count = field(entry.trackCount, entry.songCount, entry.total)
  const actions = <ResourceActions id={id} name={title} />
  const detail = kind === "toplist" ? ranking : query

  return <div className="flex min-w-0 flex-col gap-5">
    <CatalogState pending={detail.isPending} fallback={<ResourceHeaderSkeleton label={title} showCover={showCover} description actions={kind === "artist" ? 1 : 4} />}
      error={detail.data ? undefined : detail.error} retry={detail.refetch} empty={!meta}>
      {kind === "toplist" ? <PlaylistDetailHeader name={title} cover={meta?.picUrl} description={description}
        tracks={songs} trackCount={count ? Number(count) : undefined} actions={actions} />
        : <ResourceHeader name={title} cover={meta?.picUrl} showCover={showCover} artist={kind === "artist"} description={description}
          details={<>
            {meta?.artistName && <span>{meta.artistName}</span>}
            {field(album.aDate, album.publishDate, album.publishTime) && <time>{field(album.aDate, album.publishDate, album.publishTime)}</time>}
            {kind === "album" && <span>{songs.length} 首</span>}
          </>}
          tracks={kind === "album" ? songs : undefined}
          actions={<>{kind === "album" && <><EnqueuePlaylistButton tracks={songs} /><QqSubscription kind="album" id={id} /></>}{actions}</>}
        />}
      {kind === "album" && (/^[1-9]\d*$/.test(albumCommentId)
        ? <ResourceSongSections id={id} type={3} root="/qq/album" comments={<QqComments id={albumCommentId} kind="album" />}>
          <CatalogTracks tracks={songs} filterable playAllInHeader trackActions={(track, onPlay) => <QqTrackActions track={track} onPlay={onPlay} />} />
        </ResourceSongSections>
        : <CatalogTracks tracks={songs} filterable playAllInHeader trackActions={(track, onPlay) => <QqTrackActions track={track} onPlay={onPlay} />} />)}
      {kind === "toplist" && <>
        <CatalogTracks tracks={songs} filterable playAllInHeader trackActions={(track, onPlay) => <QqTrackActions track={track} onPlay={onPlay} />} />
        <LoadMore more={ranking.hasNextPage} busy={ranking.isFetchingNextPage} failed={ranking.isFetchNextPageError} load={ranking.fetchNextPage} />
      </>}
      {kind === "artist" && <>
        <CatalogNavigation root="/qq/artist" tabs={artistSections} active={artistTab} label="歌手内容"
          query={new URLSearchParams(view.toString())} queryTab={{ name: "tab", defaultValue: "songs" }} />
        {artistTab === "albums" ? <>
          <CatalogState error={artistAlbums.data ? undefined : artistAlbums.error} retry={artistAlbums.refetch}>
            <QqResults kind="album" items={artistAlbums.data?.pages.flatMap((page) => page.items)} pending={artistAlbums.isPending} />
          </CatalogState>
          <More available={artistAlbums.hasNextPage} busy={artistAlbums.isFetchingNextPage} load={artistAlbums.fetchNextPage} />
          {artistAlbums.data && artistAlbums.isFetchNextPageError && <p role="alert">未能加载下一页，可以重试。</p>}
        </> : <PagedResults path={`singer/${artistTab}`} params={{ mid: id }} dataKey={artistTab} kind={artistTab === "songs" ? "songs" : "video"} />}
      </>}
    </CatalogState>
  </div>
}

function QqMvDetail({ id }: { id: string }) {
  return <VideoDetail id={id} type="mv" autoplay={false} source={{
    provider: "qq",
    artistHref: (id) => qqDetailPath("artist", id),
    actions: (name) => <ResourceActions id={id} name={name} />,
    loadMetadata: async (signal) => {
      const mv = record((await qqRequest("mv/detail", { vid: id }, signal)).mv)
      const info = qqEntry("video", { ...mv, id })
      if (!info) throw new Error("未找到 MV 详情")
      return {
        name: info.name, cover: info.picUrl, description: info.description,
        publishTime: typeof mv.publishTime === "number" && mv.publishTime > 0 ? mv.publishTime * 1000 : undefined,
        playCount: typeof mv.playCount === "number" ? mv.playCount : undefined,
        artists: rows(mv.singers).flatMap((singer) => {
          const id = field(singer.mid, singer.singerMid)
          const name = field(singer.name, singer.singerName)
          return id && name ? [{ id, name }] : []
        }),
        artistName: info.artistName,
      }
    },
    loadUrl: async (signal) => {
      const { files } = await qqRequest("mv/url", { vid: id }, signal)
      const urls = rows(files).flatMap((file) => Array.isArray(file.urls) ? file.urls : [])
        .filter((url): url is string => typeof url === "string" && /^https?:\/\//i.test(url))
      if (!urls.length) throw new Error("没有可用的视频播放地址")
      return [...new Set(urls.map((url) => url.replace(/^http:/i, "https:")))]
    },
  }} />
}

function QqSong({ id }: { id: string }) {
  const song = useQqData(`getSongInfo/${encodeURIComponent(id)}`)
  const section = record(record(record(song.data?.response).songinfo).data)
  const info = record(section.track_info)
  const tracks = qqTracks([info])
  const track = tracks[0]
  return <section className="flex min-w-0 flex-col gap-5">
    <CatalogState pending={song.isPending} fallback={<ResourceHeaderSkeleton label="歌曲" actions={3} />}
      error={song.error} retry={song.refetch} empty={!track}>
      {track && <>
        <ResourceHeader name={track.title} cover={track.cover} tracks={tracks}
          details={track.artists.map(({ name, id }, index) => id
            ? <Link key={id} className="hover:underline" href={qqDetailPath("artist", id)}>{name}</Link>
            : <span key={index}>{name}</span>)}
          actions={<><EnqueuePlaylistButton tracks={tracks} /><ResourceActions id={track.id} name={track.title} /></>} />
        <CatalogTracks tracks={tracks} playAllInHeader trackActions={(track, onPlay) => <QqTrackActions track={track} onPlay={onPlay} />} />
        {track.qqSongId && <QqComments id={track.qqSongId} />}
      </>}
    </CatalogState>
  </section>
}

export function QqPage({ section }: { section: string }) {
  const params = useSearchParams()
  const id = params.get("id")?.trim()
  if (section === "search" || section.startsWith("search/")) return <QqSearch section={(section.split("/")[1] ?? "songs") as keyof typeof searchSections} />
  switch (section) {
    case "": return <QqHome />
    case "playlists": return <QqPlaylists />
    case "toplists": return <QqToplists />
    case "new": return <QqNewMusic />
    case "artists": return <QqArtists />
    case "cloud": return <QqCloud />
    case "song": return id ? <QqSong id={id} /> : <Resource title="缺少歌曲编号"><Link href="/qq">返回首页</Link></Resource>
    case "mvs": return <QqMvs />
    case "daily": return <QqPrivateTracks title={pageTitles.dailySongs} path="user/daily-songs" />
    case "fm": return <QqFmPage />
    case "liked": return <QqPrivateTracks title={pageTitles.likedSongs} path="user/liked-songs" />
    case "account": return <QqAccount />
    case "library": return <QqLibrary />
    case "playlist": return id ? <QqPlaylistPage key={id} id={id} ownedHint={params.get("owned") === "1"} title={params.get("title") ?? undefined} />
      : <Resource title="缺少资源编号"><Link href="/qq">返回首页</Link></Resource>
    case "mv": return id ? <QqMvDetail key={id} id={id} /> : <Resource title="缺少资源编号"><Link href="/qq">返回首页</Link></Resource>
    case "album": case "artist": case "toplist":
      return id ? <QqDetail key={`${section}:${id}`} kind={section} id={id} /> : <Resource title="缺少资源编号"><Link href="/qq">返回首页</Link></Resource>
    default: return null
  }
}
