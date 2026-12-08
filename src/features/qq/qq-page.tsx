"use client"

import Link from "next/link"
import type { ReactNode } from "react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useSearchParams } from "next/navigation"
import { Button, buttonVariants } from "@/components/ui/button"
import { LoadingStatus } from "@/components/ui/loading-status"
import { CatalogGrid, CatalogState, CatalogTracks, type CatalogKind } from "@/features/catalog/catalog-content"
import { PageHeader } from "@/features/shell/page-header"
import { CatalogNavigation } from "@/features/shell/catalog-navigation"
import { field, qqDetailPath, qqEntries, qqEntry, qqRequest, qqTracks, record, rows } from "./qq-api"
import { QqAccount } from "./qq-account"
import { QqCloud, QqLibrary, QqOwnedPlaylist, QqPrivateTracks, QqSubscription, QqTrackActions } from "./qq-library"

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
        trackActions={(track) => <QqTrackActions track={track} />} />
    </CatalogState>
  }
  const cardKind = kind === "toplist" ? "playlist" : kind
  const entries = qqEntries(cardKind, items)
  return <CatalogState empty={!pending && !entries.length}>
    <CatalogGrid kind={cardKind} entries={entries} loadingCount={pending ? 6 : 0} href={(item) => qqDetailPath(kind, item.id)} />
  </CatalogState>
}

function Shelf({ title, href, path, dataKey, kind, params }: {
  title: string; href?: string; path: string; dataKey: string; kind: CollectionKind; params?: Params
}) {
  const query = useQqData(path, params)
  return <section aria-label={title} className="flex flex-col gap-3">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">{title}</h2>
      {href && <Link className={buttonVariants({ size: "sm", variant: "ghost" })} href={href}>查看全部</Link>}
    </div>
    <CatalogState error={query.error} retry={query.refetch}>
      <QqResults kind={kind} items={query.data?.[dataKey]} pending={query.isPending} />
    </CatalogState>
  </section>
}

function QqHall() {
  return <div className="flex flex-col gap-8">
    <PageHeader title="QQ 音乐馆" />
    <Shelf title="推荐歌单" href="/qq/playlists" path="recommend/playlists" dataKey="playlists" kind="playlist" params={{ limit: 6 }} />
    <Shelf title="新碟上架" href="/qq/new" path="recommend/new-albums" dataKey="albums" kind="album" params={{ limit: 6 }} />
    <Shelf title="精选 MV" href="/qq/mvs" path="mv/list" dataKey="mvs" kind="video" params={{ limit: 6 }} />
  </div>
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
  const params = new URLSearchParams(keyword ? { keyword } : {})
  const hotWords = rows(hot.data?.items ?? hot.data?.hotkeys ?? hot.data?.keywords)
    .map((entry) => field(entry.keyword, entry.searchWord, entry.query, entry.name)).filter(Boolean)
  return <div className="flex flex-col gap-4">
    <PageHeader title={keyword ? `搜索「${keyword}」` : "搜索 QQ 音乐"} />
    {keyword ? <>
      <CatalogNavigation root="/qq/search" tabs={searchSections} active={section} query={params} />
      <CatalogState error={search.data ? undefined : search.error} retry={search.refetch}>
        <QqResults kind={kind} items={search.data?.pages.flatMap((result) => rows(result.items))} pending={search.isPending} />
      </CatalogState>
      <More available={search.hasNextPage} busy={search.isFetchingNextPage} load={search.fetchNextPage} />
      {search.data && search.isFetchNextPageError && <p role="alert">未能加载下一页，可以重试。</p>}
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

function QqPlaylists() {
  const categories = useQqData("recommend/categories")
  const params = useSearchParams()
  const selection = params.get("category") ?? ""
  const filters = [{ id: "", name: "推荐" }, ...rows(categories.data?.groups).flatMap((group) => rows(group.categories)).flatMap((category) => {
    const id = field(category.id)
    const name = field(category.name)
    return id && name ? [{ id, name }] : []
  })]
  return <div className="flex flex-col gap-4">
    <PageHeader title="分类歌单" />
    <CatalogState pending={categories.isPending} fallback={<LoadingStatus label="正在加载歌单分类" />} error={categories.error} retry={categories.refetch}>
      <nav className="flex flex-wrap gap-2" aria-label="歌单分类">
        {filters.map(({ id, name }) => {
          const query = new URLSearchParams(params.toString())
          if (id) query.set("category", id)
          else query.delete("category")
          return <Link className={buttonVariants({ variant: selection === id ? "secondary" : "outline" })}
            key={id} href={query.size ? `/qq/playlists?${query}` : "/qq/playlists"} scroll={false}
            aria-current={selection === id ? "true" : undefined}>{name}</Link>
        })}
      </nav>
    </CatalogState>
    {selection ? <PagedResults path="recommend/category-playlists" params={{ id: selection }} dataKey="playlists" kind="playlist" paging="page" />
      : <Shelf title="推荐歌单" path="recommend/playlists" dataKey="playlists" kind="playlist" />}
  </div>
}

function QqToplists() {
  const query = useQqData("recommend/toplists")
  const groups = rows(query.data?.groups)
  return <div className="flex flex-col gap-6">
    <PageHeader title="排行榜" />
    <CatalogState pending={query.isPending} fallback={<LoadingStatus label="正在加载排行榜" />} error={query.error} retry={query.refetch} empty={!groups.length}>
      {groups.map((group) => <section key={field(group.id)} className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">{field(group.name)}</h2>
        <QqResults kind="toplist" items={group.toplists} />
      </section>)}
    </CatalogState>
  </div>
}

function Resource({ title, description, children, actions }: {
  title: string; description?: string; children: ReactNode; actions?: ReactNode
}) {
  return <div className="flex flex-col gap-4">
    <PageHeader title={title} description={description} actions={actions} />
    {children}
  </div>
}

function QqDetail({ kind, id }: { kind: "playlist" | "album" | "artist" | "toplist" | "mv"; id: string }) {
  const request: Record<typeof kind, [string, Params]> = {
    playlist: [`getSongListDetail/${encodeURIComponent(id)}`, { disstid: id }],
    album: ["getAlbumInfo", { albummid: id }], artist: ["singer/detail", { mid: id }],
    toplist: ["recommend/toplist", { id, limit: 1 }], mv: ["mv/detail", { vid: id }],
  }
  const [path, params] = request[kind]
  const query = useQqData(path, params)
  const video = useQqData("mv/url", { vid: id }, kind === "mv")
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
  const playlist = rows(response.cdlist)[0] ?? {}
  const album = record(response.data)
  const entry = kind === "playlist" ? playlist : kind === "album" ? album : record(query.data?.[{ artist: "singer", toplist: "toplist", mv: "mv" }[kind]])
  const meta = qqEntry(kind === "toplist" ? "playlist" : kind === "mv" ? "video" : kind, { id, ...entry })
  return <CatalogState pending={query.isPending} fallback={<LoadingStatus label="正在加载详情" />} error={query.error} retry={query.refetch}>
    <Resource title={meta?.name || field(entry.title, entry.name, entry.dissname) || "QQ 音乐详情"} description={field(entry.desc, entry.description, entry.intro) || undefined}
      actions={kind === "playlist" || kind === "album" ? <QqSubscription kind={kind} id={id} /> : undefined}>
      {kind === "playlist" && <QqResults kind="songs" items={playlist.songlist} />}
      {kind === "album" && <QqResults kind="songs" items={album.list} />}
      {kind === "toplist" && <PagedResults path="recommend/toplist" params={{ id }} dataKey="songs" kind="songs" />}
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
      {kind === "mv" && <CatalogState pending={video.isPending} fallback={<LoadingStatus label="正在加载 MV" />} error={video.error} retry={video.refetch}>
        <QqVideo files={video.data?.files} title={meta?.name} />
      </CatalogState>}
    </Resource>
  </CatalogState>
}

function QqVideo({ files, title }: { files: unknown; title?: string }) {
  const sources = rows(files).flatMap((file) => Array.isArray(file.urls) ? file.urls : [])
    .filter((url): url is string => typeof url === "string" && /^https?:\/\//.test(url))
  return <CatalogState empty={!sources.length}>
    <video aria-label={title ?? "音乐视频"} className="aspect-video w-full rounded-md bg-black" controls playsInline preload="metadata">
      {sources.map((url) => <source key={url} src={url.replace(/^http:/, "https:")} type="video/mp4" />)}
    </video>
  </CatalogState>
}

function QqSong({ id }: { id: string }) {
  const song = useQqData(`getSongInfo/${encodeURIComponent(id)}`)
  const section = record(record(record(song.data?.response).songinfo).data)
  const info = record(section.track_info)
  const tracks = qqTracks([info])
  const track = tracks[0]
  return <CatalogState pending={song.isPending} fallback={<LoadingStatus label="正在加载歌曲" />} error={song.error} retry={song.refetch} empty={!track}>
    {track && <Resource title={track.title} description={track.artists.map(({ name }) => name).join(" · ")}>
      <QqResults kind="songs" items={[info]} />
      {track.qqSongId && <QqComments id={track.qqSongId} />}
    </Resource>}
  </CatalogState>
}

function QqComments({ id }: { id: number }) {
  const comments = useInfiniteQuery({
    queryKey: ["qq", "comment", id], initialPageParam: { page: 0, cursor: "" }, retry: false,
    queryFn: ({ signal, pageParam }) => qqRequest("comment/list", { id, ...pageParam }, signal),
    getNextPageParam: (last, _pages, previous) => {
      const cursor = field(last.nextCursor)
      return cursor && cursor !== previous.cursor && record(last.data).morecomment !== 0
        ? { page: previous.page + 1, cursor } : undefined
    },
  })
  const items = comments.data?.pages.flatMap((page, index) => {
    const data = record(page.data)
    const latest = rows(record(data.comment).commentlist)
    return index === 0 ? [...rows(record(data.hot_comment).commentlist), ...latest] : latest
  }) ?? []
  const unique = [...new Map(items.map((item, index) => [field(item.rootcommentid, item.commentid) || String(index), item]))]
  return <section className="flex flex-col gap-3" aria-label="歌曲评论">
    <h2 className="text-lg font-semibold">歌曲评论</h2>
    <CatalogState pending={comments.isPending} fallback={<LoadingStatus label="正在加载评论" />}
      error={comments.error && !comments.data && !("status" in comments.error && comments.error.status === 422) ? comments.error : undefined}
      empty={!unique.length} retry={comments.refetch}>
      <ul className="divide-y">{unique.map(([key, item]) => <li key={key} className="flex flex-col gap-1 py-3">
        <p className="text-sm font-medium">{field(item.nick, item.rootcommentnick)}</p>
        <p className="wrap-anywhere whitespace-pre-wrap text-sm">{field(item.rootcommentcontent)}</p>
      </li>)}</ul>
      <More available={comments.hasNextPage} busy={comments.isFetchingNextPage} load={comments.fetchNextPage} />
    </CatalogState>
  </section>
}

export function QqPage({ section }: { section: string }) {
  const params = useSearchParams()
  const id = params.get("id")?.trim()
  if (section === "playlist" && id && params.get("owned") === "1") return <QqOwnedPlaylist id={id} title={params.get("title") ?? undefined} />
  if (section === "search" || section.startsWith("search/")) return <QqSearch section={(section.split("/")[1] ?? "songs") as keyof typeof searchSections} />
  switch (section) {
    case "": return <QqHall />
    case "playlists": return <QqPlaylists />
    case "toplists": return <QqToplists />
    case "new": return <Resource title="新歌新碟">
      <Shelf title="新歌速递" path="recommend/new-songs" dataKey="songs" kind="songs" />
      <Shelf title="新碟上架" path="recommend/new-albums" dataKey="albums" kind="album" />
    </Resource>
    case "artists": return <Resource title="歌手"><PagedResults path="singer/list" dataKey="singers" kind="artist" /></Resource>
    case "cloud": return <QqCloud />
    case "song": return id ? <QqSong id={id} /> : <Resource title="缺少歌曲编号"><Link href="/qq">返回音乐馆</Link></Resource>
    case "mvs": return <Resource title="音乐视频"><PagedResults path="mv/list" dataKey="mvs" kind="video" /></Resource>
    case "daily": return <QqPrivateTracks title="每日 30 首" path="user/daily-songs" />
    case "fm": return <QqPrivateTracks title="私人 FM" path="user/personal-fm" />
    case "liked": return <QqPrivateTracks title="我喜欢" path="user/liked-songs" />
    case "account": return <QqAccount />
    case "library": return <QqLibrary />
    case "playlist": case "album": case "artist": case "toplist": case "mv":
      return id ? <QqDetail key={`${section}:${id}`} kind={section} id={id} /> : <Resource title="缺少资源编号"><Link href="/qq">返回音乐馆</Link></Resource>
    default: return null
  }
}
