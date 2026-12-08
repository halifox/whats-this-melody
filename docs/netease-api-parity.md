# NetEase API migration checklist

The original SPlayer-Server lockfile resolves `@neteasecloudmusicapienhanced/api` to **4.40.1**. The publisher specifies the [api-enhanced repository](https://github.com/NeteaseCloudMusicApiEnhanced/api-enhanced) and distributes the [4.40.1 source archive](https://registry.npmjs.org/@neteasecloudmusicapienhanced/api/-/api-4.40.1.tgz) under the MIT license. The downloaded archive matched the SPlayer lockfile and package metadata before extraction.

```text
sha512-RUpVnxUCkeEt0yYeElc+UvCXqucikI/PIlJaLj18FlwHQ8X9wk4QkM/h7C+qePC97COMODcmgRXKgWO94YLuWA==
```

The source is stored locally under `.reference/NeteaseCloudMusicApiEnhanced`. The source-derived browser protocol code retains the [upstream MIT license](../src/features/netease/protocol/LICENSE). The browser uses XEAPI for all NetEase business requests.

## Routes

Paths are logical endpoints accepted by the browser Axios client. The request interceptor maps each business endpoint to an XEAPI route and form payload, then sends a POST to `/api/netease-proxy/xeapi/*`. The key exchange uses the fixed `/api/netease-proxy/api/gorilla/anti/crawler/security/key/get` bootstrap path. In the Enhanced reference, module filenames generally use underscores in place of path separators. The names `/personal_fm` and `/fm_trash` retain their underscores.

| Feature | Frontend paths |
| --- | --- |
| Search | `/cloudsearch`, `/search/hot/detail`, `/search/suggest`, `/search/multimatch` |
| Home and discovery | `/personalized`, `/top/artists`, `/top/song`, `/artist/list`, `/album/new`, `/dj/recommend`, `/playlist/highquality/tags`, `/top/playlist`, `/top/playlist/highquality`, `/toplist/detail`, `/mv/all`, `/playlist/catlist` |
| Catalog details | `/album`, `/album/detail/dynamic`, `/artist/album`, `/artist/mv`, `/song/detail`, `/artist/detail`, `/artist/songs`, `/playlist/detail` |
| Song wiki | `/song/wiki/summary`, `/music/first/listen/info`, `/sheet/list`, `/sheet/preview` |
| Playback and downloads | `/song/music/detail`, `/song/url`, `/song/download/url/v1`, `/song/dynamic/cover`, `/lyric/new`, `/song/url/v1` |
| Video and MV | `/mv/detail`, `/mv/detail/info`, `/mv/url`, `/video/detail`, `/video/detail/info`, `/video/url` |
| Radio and FM | `/dj/catelist`, `/dj/toplist`, `/dj/category/recommend`, `/dj/radio/hot`, `/dj/recommend/type`, `/dj/detail`, `/dj/program`, `/dj/program/detail`, `/personal_fm`, `/fm_trash` |
| Comments | `/comment/new`, `/hug/comment`, `/comment/hug/list`, `/comment/hot`, `/resource/like` |
| Login and account | `/login/qr/key`, `/login/qr/check`, `/countries/code/list`, `/login/refresh`, `/logout`, `/captcha/sent`, `/captcha/verify`, `/login/cellphone`, `/login/status`, `/user/account`, `/user/detail`, `/user/subcount` |
| Collections and recommendations | `/user/playlist`, `/album/sublist`, `/artist/sublist`, `/mv/sublist`, `/dj/sublist`, `/like`, `/album/sub`, `/artist/sub`, `/mv/sub`, `/dj/sub`, `/recommend/songs`, `/recommend/songs/dislike`, `/likelist`, `/playmode/intelligence/list`, `/playlist/subscribe` |
| Playlist editing | `/playlist/create`, `/playlist/delete`, `/playlist/update`, `/playlist/privacy`, `/playlist/tracks`, `/song/order/update` |
| Cloud and scrobbling | `/user/cloud`, `/user/cloud/del`, `/cloud/match`, `/cloud/import/check`, `/cloud/import`, `/scrobble` |

## Browser request contract

- The browser Axios client accepts logical GET and POST inputs. Body values take precedence over query values. Explicit session cookies take precedence, including on requests marked `noCookie`. An explicit empty cookie suppresses the active account.
- The client reads `/playlist/detail` once per playlist load, reuses embedded tracks, and requests missing IDs in batches of up to 500. Each batch passes comma-separated IDs to `/song/detail`, which maps to one `/xeapi/v3/song/detail` relay request per batch. The client assembles the results in `playlist.trackIds` order. General song details share the same endpoint.
- The client passes `pid`, `tracks`, and `op` to `/playlist/tracks`, and `pid` and a JSON array string in `ids` to `/song/order/update`. `/playlist/tracks` wraps an accepted first response in `{ status, body }`. When the first body contains numeric `code: 512`, the browser Axios interceptor repeats the ID list and retries once on the same upstream path. The retried response keeps its status and body.
- For cloud import, the browser reads file metadata from `/song/url/v1` and passes `md5`, `bitrate` (kbps), `fileSize`, and optional `id` to `/cloud/import/check`. A successful check maps the upstream song ID to a string in `data.songId`. A usable ID is required for `/cloud/import`, which also receives `bitrate`, `song`, and `fileType`. Optional `artist` and `album` default to `未知`. Each operation requires a nonblank `MUSIC_U` and fails locally with status 401 if the session is missing. NetEase evaluates account permissions.
- At the playback threshold, the browser calls `/scrobble` with `action=startplay`, then calls it with `action=play` after success. Both calls include `id` and `sourceid`, and `play` includes `time` in integer seconds. Each call sends one XEAPI log using the Android device profile. If `play` fails, the browser can retry that stage after a delay while retaining the successful `startplay` result for the current playback.
- Anonymous browsing and UID mode retain public reads. QR, country codes, SMS and phone authentication exclude the active account. QR polling accepts the key in the logical POST body. SMS and phone login accept the phone and verification fields in the logical POST body. Session verification, refresh and logout can use an explicit session independently of the active account.
- The client omits unset form parameters and encodes scalar values as strings. Structured fields use the JSON strings defined by their endpoint.
- The relay uses native `fetch` for allowlisted POSTs to `https://interface3.music.163.com` and returns the upstream status and response bytes with `Cache-Control: no-store`. The browser sends the NetEase cookie in `X-Netease-Cookie` with credentials omitted. Returned session cookies travel through `X-Netease-Set-Cookie` and feed the login response mapper.
- Axios decodes upstream responses in the browser and applies endpoint-specific mappings. Catalog requests reject numeric application codes besides 0 and 200. Library requests validate the application result, including nested playlist track mutation results. QR polling consumes codes 800–803. Login and refresh read the cookie string from the mapped JSON body.
- The client preserves caller cancellation and the 15-second browser deadline. IP settings choose the configured `realIP` or a randomly selected Chinese IP. The relay validates the forwarded IP header.

## Feature verification

| Flow | Response and behavior to check |
| --- | --- |
| Search and discover | Read `result` for search and suggestions, `data` for hot terms and top songs, and collection-specific fields for discovery. Preserve offsets and the high-quality playlist cursor `before`. |
| Catalog and wiki | Read `album`, `songs`, `playlist`, `data.artist`, `hotAlbums` and `mvs` where requested. Preserve the first-listen, summary, sheet list and preview response nesting. |
| Playback | Read quality metadata under `data`; resolve Dolby through `/song/url` with `br=999000` and `immerseType=c51`, and other levels through `/song/url/v1`. Preserve `data[0].url`, `freeTrialInfo` and track file metadata. The download variant reads `data.url` and `data.type`. Animated covers read `data.videoPlayUrl`; lyrics consume original, translated and enhanced lyric fields. |
| Video, radio and comments | Preserve video IDs as strings. MV detail and stats send `mvid`, whereas regular video detail and stats send `id` and `vid` respectively. Playback variants share `id` and use different resolution inputs. Support radio program pagination and `program` detail. Comments depend on cursor pagination, `hotComments`, mutation result codes and the nested hug count. |
| Account and collections | Verify QR methods, SMS and phone login, explicit-cookie verification and refresh, and UID-only public profile and playlist reads. Keep `playlist` for user playlists, `djRadios` for subscribed radio and `data` for other collections. Preserve `data.dailySongs` and heartbeat's `data` queue. |
| Playlist, favorites and cloud | Verify playlist display and play-all order across detail batches. Exercise subscription and editing with a signed-in account and check the nested success result for track editing. Cloud reads preserve `data`, `count`, `size`, `maxSize`, and `hasMore`. Verify the import receives the song ID returned by the check and handles `data.failed`. |
| FM and scrobbling | FM reads `data`. Moving the playing track to trash preserves the mutation result code. Verify the order of the scrobble requests and the result code from each upstream response. |

## Transport verification and gaps

- The relay targets `https://interface3.music.163.com` for business requests, XEAPI public-key discovery and guest registration. The browser plays audio from the CDN URL returned by NetEase and encodes the NetEase login page URL in the QR code.
- The fixed-host audit completed 36 public anonymous read cases after unset form parameters were omitted. It covered standard playback URL resolution with file metadata, searches, lyrics and catalog reads. A real QR key was issued, and the unscanned login check returned code `801`.
- Before the XEAPI-only migration, isolated comparisons exercised EAPI for search, lyrics, playlist detail and QR key retrieval and WEAPI for hot search. Four anonymous high-quality requests returned three 320 kbps MP3s and one 128 kbps trial. Guest registration returned `MUSIC_A` in one run and omitted it in another. The anonymous cloud list returned code `301`. An anonymous cloud import check returned code `-460` in both that fixed-host trial and a separate `interfacepc` comparison.
- Fixtures exercise signed-in flows, cloud import writes and scrobble. Live QR login completion, real account writes including playlist subscription, Hi-Res playback, authenticated cloud access and import, and scrobble acceptance still require a test account.
- Release the browser bundle and `/api/netease-proxy` handler together so the browser's protocol paths match the relay's allowlist.
- The Enhanced transport reference is in `util/option.js`, `util/request.js`, `util/crypto.js`, `util/index.js` and `util/config.json`. The browser negotiates XEAPI with the upstream public key and fresh per-request key material. Axios accepts plain JSON and decodes encrypted XEAPI responses.

Browser scenarios are under `tests/e2e`. Axios request tests live in `src/features/netease/netease.test.ts`, while protocol mapping and codec tests live in `src/features/netease/protocol`. The relay has separate handler tests with mocked upstream responses.
