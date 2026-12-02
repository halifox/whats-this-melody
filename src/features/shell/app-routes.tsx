import { lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { HomePage } from '@/features/catalog/home-page'
import { PersonalFmPage } from '@/features/media/personal-fm'
import { PlaybackHistory } from '@/features/now-playing/player-bar'

const SearchPage = lazy(() => import('@/features/catalog/search-page').then(({ SearchPage }) => ({ default: SearchPage })))
const DiscoverPage = lazy(() => import('@/features/catalog/discover-page').then(({ DiscoverPage }) => ({ default: DiscoverPage })))
const ArtistPage = lazy(() => import('@/features/catalog/catalog-details').then(({ ArtistPage }) => ({ default: ArtistPage })))
const AlbumPage = lazy(() => import('@/features/catalog/catalog-details').then(({ AlbumPage }) => ({ default: AlbumPage })))
const PlaylistPage = lazy(() => import('@/features/catalog/catalog-details').then(({ PlaylistPage }) => ({ default: PlaylistPage })))
const SongWikiPage = lazy(() => import('@/features/catalog/song-wiki-page').then(({ SongWikiPage }) => ({ default: SongWikiPage })))
const CloudPage = lazy(() => import('@/features/library/library-pages').then(({ CloudPage }) => ({ default: CloudPage })))
const DailySongsPage = lazy(() => import('@/features/library/library-pages').then(({ DailySongsPage }) => ({ default: DailySongsPage })))
const LibraryPage = lazy(() => import('@/features/library/library-pages').then(({ LibraryPage }) => ({ default: LibraryPage })))
const LikedSongsPage = lazy(() => import('@/features/library/library-pages').then(({ LikedSongsPage }) => ({ default: LikedSongsPage })))
const CommentPage = lazy(() => import('@/features/media/comments').then(({ CommentPage }) => ({ default: CommentPage })))
const RadioHotPage = lazy(() => import('@/features/media/radio').then(({ RadioHotPage }) => ({ default: RadioHotPage })))
const RadioPage = lazy(() => import('@/features/media/radio').then(({ RadioPage }) => ({ default: RadioPage })))
const RadioTypePage = lazy(() => import('@/features/media/radio').then(({ RadioTypePage }) => ({ default: RadioTypePage })))
const VideoPage = lazy(() => import('@/features/media/video').then(({ VideoPage }) => ({ default: VideoPage })))
const SettingsPage = lazy(() => import('@/features/settings/settings-page').then(({ SettingsPage }) => ({ default: SettingsPage })))
const StreamingLibrary = lazy(() => import('@/features/streaming/library').then(({ StreamingLibrary }) => ({ default: StreamingLibrary })))
const StreamingPlaylist = lazy(() => import('@/features/streaming/library').then(({ StreamingPlaylist }) => ({ default: StreamingPlaylist })))

function LoadingPage() {
  return <div className="space-y-5 py-3" role="status" aria-label="正在加载页面">
    <Skeleton className="h-9 w-40" />
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="aspect-square w-full max-w-70" />)}
    </div>
  </div>
}

function PreserveQuery({ to }: { to: string }) {
  const location = useLocation()
  return <Navigate replace to={`${to}${location.search}`} />
}

function RequireQuery({ names, children }: { names: string[]; children: ReactNode }) {
  const [query] = useSearchParams()
  return names.every((name) => query.get(name)?.trim()) ? children : <Navigate replace to="/403" />
}

function ErrorPage({ status }: { status: 403 | 404 | 500 }) {
  const titles = { 403: '无法打开此页面', 404: '找不到此页面', 500: '页面加载失败' }
  return <div className="mx-auto flex min-h-[55dvh] max-w-xl flex-col items-center justify-center gap-4 p-8 text-center">
    <span className="text-sm font-semibold text-muted-foreground tabular-nums">{status}</span>
    <h1 className="text-2xl font-semibold">{titles[status]}</h1>
    <Link className={buttonVariants()} to="/">返回首页</Link>
  </div>
}

export function AppRoutes() {
  return <Suspense fallback={<LoadingPage />}><Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/search" element={<PreserveQuery to="/search/songs" />} />
    {(['songs', 'playlists', 'artists', 'albums', 'videos', 'radios'] as const).map((section) => (
      <Route key={section} path={`/search/${section}`} element={<RequireQuery names={['keyword']}><SearchPage /></RequireQuery>} />
    ))}
    <Route path="/discover" element={<Navigate replace to="/discover/playlists" />} />
    {(['playlists', 'toplists', 'artists', 'new'] as const).map((section) => <Route key={section} path={`/discover/${section}`} element={<DiscoverPage />} />)}
    <Route path="/artist" element={<PreserveQuery to="/artist/songs" />} />
    {(['songs', 'albums', 'videos'] as const).map((section) => <Route key={section} path={`/artist/${section}`} element={<RequireQuery names={['id']}><ArtistPage /></RequireQuery>} />)}
    <Route path="/album" element={<RequireQuery names={['id']}><AlbumPage /></RequireQuery>} />
    <Route path="/playlist" element={<RequireQuery names={['id']}><PlaylistPage /></RequireQuery>} />
    <Route path="/song/wiki" element={<RequireQuery names={['id']}><SongWikiPage /></RequireQuery>} />
    <Route path="/comment" element={<RequireQuery names={['id']}><CommentPage /></RequireQuery>} />
    <Route path="/video" element={<RequireQuery names={['id']}><VideoPage /></RequireQuery>} />
    <Route path="/radio" element={<RequireQuery names={['id']}><RadioPage /></RequireQuery>} />
    <Route path="/radio-hot" element={<RadioHotPage />} />
    <Route path="/radio-type" element={<RequireQuery names={['id', 'name']}><RadioTypePage /></RequireQuery>} />
    <Route path="/personal-fm" element={<PersonalFmPage />} />
    <Route path="/daily-songs" element={<DailySongsPage />} />
    <Route path="/like-songs" element={<LikedSongsPage />} />
    <Route path="/cloud" element={<CloudPage />} />
    <Route path="/like" element={<Navigate replace to="/like/playlists" />} />
    {(['playlists', 'albums', 'artists', 'videos', 'radios'] as const).map((kind) => <Route key={kind} path={`/like/${kind}`} element={<LibraryPage kind={kind} />} />)}
    <Route path="/streaming" element={<Navigate replace to="/streaming/songs" />} />
    {(['songs', 'artists', 'albums', 'playlists'] as const).map((section) => <Route key={section} path={`/streaming/${section}`} element={<StreamingLibrary section={section} />} />)}
    <Route path="/streaming-playlist" element={<RequireQuery names={['id']}><StreamingPlaylist /></RequireQuery>} />
    <Route path="/history" element={<PlaybackHistory />} />
    <Route path="/settings/*" element={<SettingsPage />} />
    <Route path="/403" element={<ErrorPage status={403} />} />
    <Route path="/404" element={<ErrorPage status={404} />} />
    <Route path="/500" element={<ErrorPage status={500} />} />
    <Route path="*" element={<Navigate replace to="/404" />} />
  </Routes></Suspense>
}

