// Shared route contracts; labels, queries and rendering remain page-local.
export const searchSections = ["songs", "playlists", "artists", "albums", "videos", "radios"] as const
export const discoverSections = ["recommendations", "playlists", "toplists", "artists", "new"] as const
export const artistSections = ["songs", "albums", "videos"] as const

export type SearchSection = typeof searchSections[number]
export type DiscoverSection = typeof discoverSections[number]
export type ArtistSection = typeof artistSections[number]
