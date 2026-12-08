import { albumSubscribe } from "./upstream/routes/operations/albumSubscribe"
import { commentList } from "./upstream/routes/operations/commentList"
import { getFavoriteMvs } from "./upstream/routes/operations/favoriteMvs"
import { getAlbumInfo } from "./upstream/routes/operations/getAlbumInfo"
import { getLyricOperation } from "./upstream/routes/operations/getLyric"
import { getMusicPlay } from "./upstream/routes/operations/getMusicPlay"
import { getOwnedPlaylistSongs } from "./upstream/routes/operations/getOwnedPlaylistSongs"
import { getSingerAlbum } from "./upstream/routes/operations/getSingerAlbum"
import { getSongInfo } from "./upstream/routes/operations/getSongInfo"
import { getSongListDetail } from "./upstream/routes/operations/getSongListDetail"
import { getUserAlbums } from "./upstream/routes/operations/getUserAlbums"
import { getUserLikedSongs } from "./upstream/routes/operations/getUserLikedSongs"
import { getUserPlaylist } from "./upstream/routes/operations/getUserPlaylist"
import { loginChannels } from "./upstream/routes/operations/loginChannels"
import { loginRefresh } from "./upstream/routes/operations/loginRefresh"
import { loginStatus } from "./upstream/routes/operations/loginStatus"
import { logout } from "./upstream/routes/operations/logout"
import { getHotComments, getMvDetail, getMvList, getMvUrl, getNewComments, getSingerDetail, getSingerMvs, getSingerSongs, listSingers } from "./upstream/routes/operations/mediaCatalog"
import { playlistCreate, playlistDelete, playlistRename } from "./upstream/routes/operations/playlistManagement"
import { playlistTracks } from "./upstream/routes/operations/playlistTracks"
import { qrCancel } from "./upstream/routes/operations/qrCancel"
import { qrCheck } from "./upstream/routes/operations/qrCheck"
import { qrCreate } from "./upstream/routes/operations/qrCreate"
import { qrKey } from "./upstream/routes/operations/qrKey"
import { getRecentPlays } from "./upstream/routes/operations/recentPlays"
import { getCategoryPlaylists, getNewAlbums, getNewSongs, getPlaylistCategories, getRecommendToplistSongs, getRecommendToplists } from "./upstream/routes/operations/recommendCatalog"
import { getGuessYouLike, getPersonalFm, getRecommendPlaylists } from "./upstream/routes/operations/recommendations"
import { getHotSearches, getSearch, getSearchSuggestions } from "./upstream/routes/operations/searchCatalog"
import { songLike } from "./upstream/routes/operations/songLike"
import { playlistSubscribe, subscriptionStatus } from "./upstream/routes/operations/subscriptions"
import { userCloud } from "./upstream/routes/operations/userCloud"
import { userDailySongs } from "./upstream/routes/operations/userDailySongs"
import { userDetail } from "./upstream/routes/operations/userDetail"
import { userVip } from "./upstream/routes/operations/userVip"
import type { OperationHandler } from "./upstream/routes/operations/types"

export interface QqOperation {
  handler: OperationHandler
  method?: "POST"
  singleQueryValues?: true
}

export const qqOperations: ReadonlyMap<string, QqOperation> = new Map<string, QqOperation>([
  ["comment/hot", { handler: getHotComments }],
  ["comment/list", { handler: commentList }],
  ["comment/new", { handler: getNewComments }],
  ["getAlbumInfo", { handler: getAlbumInfo }],
  ["getLyric", { handler: getLyricOperation }],
  ["getMusicPlay", { handler: getMusicPlay }],
  ["getSingerAlbum", { handler: getSingerAlbum }],
  ["getSongInfo", { handler: getSongInfo }],
  ["getSongListDetail", { handler: getSongListDetail }],
  ["login/channels", { handler: loginChannels }],
  ["login/qr/cancel", { handler: qrCancel, method: "POST" }],
  ["login/qr/check", { handler: qrCheck }],
  ["login/qr/create", { handler: qrCreate }],
  ["login/qr/key", { handler: qrKey }],
  ["login/refresh", { handler: loginRefresh, method: "POST" }],
  ["login/status", { handler: loginStatus }],
  ["logout", { handler: logout, method: "POST" }],
  ["mv/detail", { handler: getMvDetail }],
  ["mv/list", { handler: getMvList }],
  ["mv/url", { handler: getMvUrl }],
  ["recommend/categories", { handler: getPlaylistCategories }],
  ["recommend/category-playlists", { handler: getCategoryPlaylists }],
  ["recommend/new-albums", { handler: getNewAlbums }],
  ["recommend/new-songs", { handler: getNewSongs }],
  ["recommend/playlists", { handler: getRecommendPlaylists }],
  ["recommend/toplist", { handler: getRecommendToplistSongs }],
  ["recommend/toplists", { handler: getRecommendToplists }],
  ["search", { handler: getSearch }],
  ["search/hot", { handler: getHotSearches }],
  ["search/suggest", { handler: getSearchSuggestions }],
  ["singer/detail", { handler: getSingerDetail }],
  ["singer/list", { handler: listSingers }],
  ["singer/mvs", { handler: getSingerMvs }],
  ["singer/songs", { handler: getSingerSongs }],
  ["user/album/subscribe", { handler: albumSubscribe, method: "POST" }],
  ["user/albums", { handler: getUserAlbums }],
  ["user/cloud", { handler: userCloud }],
  ["user/daily-songs", { handler: userDailySongs }],
  ["user/detail", { handler: userDetail }],
  ["user/guess-you-like", { handler: getGuessYouLike }],
  ["user/liked-songs", { handler: getUserLikedSongs }],
  ["user/mvs", { handler: getFavoriteMvs, singleQueryValues: true }],
  ["user/personal-fm", { handler: getPersonalFm, singleQueryValues: true }],
  ["user/playlist", { handler: getUserPlaylist }],
  ["user/playlist-detail", { handler: getOwnedPlaylistSongs }],
  ["user/playlist/create", { handler: playlistCreate, method: "POST" }],
  ["user/playlist/delete", { handler: playlistDelete, method: "POST" }],
  ["user/playlist/rename", { handler: playlistRename, method: "POST" }],
  ["user/playlist/subscribe", { handler: playlistSubscribe, method: "POST" }],
  ["user/playlist/tracks", { handler: playlistTracks, method: "POST" }],
  ["user/recent-plays", { handler: getRecentPlays, singleQueryValues: true }],
  ["user/song/like", { handler: songLike, method: "POST" }],
  ["user/subscription-status", { handler: subscriptionStatus }],
  ["user/vip", { handler: userVip }],
])

export function matchQqOperation(path: string): { operation: QqOperation; params: Record<string, string> } | undefined {
  const exact = qqOperations.get(path)
  if (exact && path !== "getMusicPlay") return { operation: exact, params: {} }

  const song = /^(getMusicPlay|getSongInfo)\/([A-Za-z0-9]{14})$/.exec(path)
  if (song) {
    const operation = qqOperations.get(song[1])
    if (operation) return { operation, params: { songmid: song[2] } }
  }

  const playlist = /^getSongListDetail\/([0-9]{1,19})$/.exec(path)
  if (playlist) {
    const operation = qqOperations.get("getSongListDetail")
    if (operation) return { operation, params: { disstid: playlist[1] } }
  }
}
