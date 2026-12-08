// Shared route contracts and discovery titles.
export const searchSections = ["songs", "playlists", "artists", "albums", "videos", "radios"] as const
export const discoverSections = ["recommendations", "playlists", "toplists", "artists", "new", "mvs"] as const
export const artistSections = ["songs", "albums", "videos"] as const

export type SearchSection = typeof searchSections[number]
export type DiscoverSection = typeof discoverSections[number]
export type ArtistSection = typeof artistSections[number]

export const discoverSectionTitles = {
  recommendations: "为你推荐",
  playlists: "歌单广场",
  toplists: "排行榜",
  artists: "歌手",
  new: "最新音乐",
  mvs: "MV",
} satisfies Record<DiscoverSection, string>
