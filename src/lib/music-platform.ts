export function isQqPath(pathname: string) {
  return pathname === "/qq" || pathname.startsWith("/qq/")
}

function platformPrefix(pathname: string) {
  return pathname.match(/^\/(?:qq|wyy)(?=\/|$)/)?.[0] ?? ""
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

export function wyyHref(href: string, pathname: string) {
  return /^\/wyy(?:\/|$)/.test(pathname) && /^\/(?:$|(?:album|artist|cloud|comment|daily-songs|discover|history|like-songs|like|personal-fm|playlist|radio-hot|radio-type|radio|search|song|video)(?:[/?#]|$))/.test(href)
    ? (href === "/" ? "/wyy" : `/wyy${href}`) : href
}
