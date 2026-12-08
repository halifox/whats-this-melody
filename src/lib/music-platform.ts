export const lastMusicPlatformCookie = "music-platform"

export function isQqPath(pathname: string) {
  return pathname === "/qq" || pathname.startsWith("/qq/")
}

function platformPrefix(pathname: string) {
  return isQqPath(pathname) ? "/qq" : "/wyy"
}

export function settingsRoot(pathname: string) {
  return `${platformPrefix(pathname)}/settings`
}

export function queueHref(pathname: string) {
  return `${platformPrefix(pathname)}/queue`
}

const sharedSearchTypes = new Set(["songs", "albums", "artists", "playlists"])

export function platformHref(platform: "qq" | "wyy", pathname: string, keyword?: string | null) {
  const [, , section] = pathname.replace(/^\/(?:qq|wyy)(?=\/)/, "").split("/")
  if (!keyword || !/^\/(?:(?:qq|wyy)\/)?search(?:\/|$)/.test(pathname)) return `/${platform}`
  const type = section && sharedSearchTypes.has(section) ? section : "songs"
  return `/${platform}/search/${type}?${new URLSearchParams({ keyword })}`
}

export function wyyHref(href: string) {
  if (!/^\/(?!\/|(?:qq|wyy)(?:[/?#]|$))/.test(href)) return href
  if (/^\/(?=[?#]|$)/.test(href)) return `/wyy${href.slice(1)}`
  return `/wyy${href}`
}
