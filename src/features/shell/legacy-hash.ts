import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

const routes = new Set([
  '/', '/403', '/404', '/500', '/album', '/artist', '/cloud', '/comment', '/daily-songs',
  '/discover', '/history', '/like', '/like-songs', '/personal-fm', '/playlist', '/radio', '/radio-hot',
  '/radio-type', '/search', '/song/wiki', '/streaming', '/streaming-playlist', '/video',
])

const indexRoutes = /^\/(artist\/(songs|albums|videos)|discover\/(playlists|toplists|artists|new)|like\/(playlists|albums|artists|videos|radios)|search\/(songs|playlists|artists|albums|videos|radios)|streaming\/(songs|artists|albums|playlists))$/
const desktopRoutes = /^\/(download(?:\/(downloaded|downloading))?|local(?:\/(songs|artists|albums|folders|playlists))?|desktop-lyric)$/

export function legacyHashDestination(hash: string, search = '') {
  if (!hash.startsWith('#/')) return
  const route = hash.slice(1)
  const [pathname, query = ''] = route.split(/\?(.*)/s, 2)
  if (!/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$/.test(pathname) || route.includes('#')) return
  const path = pathname === '/' ? pathname : pathname.replace(/\/$/, '')
  if (desktopRoutes.test(path)) return '/403'
  if (!routes.has(path) && !indexRoutes.test(path)) return '/404'
  const params = new URLSearchParams(search)
  const legacyParams = new URLSearchParams(query)
  for (const key of new Set(legacyParams.keys())) {
    params.delete(key)
    for (const value of legacyParams.getAll(key)) params.append(key, value)
  }
  const suffix = params.toString()
  return suffix ? `${path}?${suffix}` : path
}

export function LegacyHashBridge() {
  const router = useRouter()
  useEffect(() => {
    function translate() {
      const destination = legacyHashDestination(window.location.hash, window.location.search)
      if (destination) router.replace(destination, { scroll: false })
    }
    translate()
    window.addEventListener('hashchange', translate)
    return () => window.removeEventListener('hashchange', translate)
  }, [router])
  return null
}
