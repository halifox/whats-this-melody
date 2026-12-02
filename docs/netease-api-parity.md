# NetEase API migration checklist

The original SPlayer-Server lockfile resolves `@neteasecloudmusicapienhanced/api` to **4.40.1**. The publisher specifies the [api-enhanced repository](https://github.com/NeteaseCloudMusicApiEnhanced/api-enhanced) and distributes the [4.40.1 source archive](https://registry.npmjs.org/@neteasecloudmusicapienhanced/api/-/api-4.40.1.tgz) under the MIT license. The downloaded archive matched the SPlayer lockfile and package metadata before extraction.

```text
sha512-RUpVnxUCkeEt0yYeElc+UvCXqucikI/PIlJaLj18FlwHQ8X9wk4QkM/h7C+qePC97COMODcmgRXKgWO94YLuWA==
```

The source is stored locally under `.reference/NeteaseCloudMusicApiEnhanced`. Preserve the upstream MIT license with any source-derived code. The route inventory below describes this app's Next.js API, using the archive as the upstream reference. Crypto modes describe the server request to NetEase. The reference's `util/config.json` sets `APP_CONF.encrypt` to true, so modules using the default mode select EAPI.

## Routes

Paths are relative to `/api/netease`. In the Enhanced reference, module filenames generally use underscores in place of path separators. The browser request contract below covers the app-specific mappings for playlist details, cloud import, and scrobbling. The public names `/personal_fm` and `/fm_trash` retain their underscores. The inventory includes endpoints chosen by library collection and subscription maps, catalog filters, quality selection and the runtime video type.

| Feature | Upstream crypto | Frontend paths |
| --- | --- | --- |
| Search | Default | `/cloudsearch` |
| Search | WEAPI | `/search/hot/detail`, `/search/suggest`, `/search/multimatch` |
| Home and discovery | WEAPI | `/personalized`, `/top/artists`, `/top/song`, `/artist/list`, `/album/new`, `/dj/recommend`, `/playlist/highquality/tags`, `/top/playlist`, `/top/playlist/highquality`, `/toplist/detail` |
| Home and discovery | Default | `/mv/all` |
| Home and discovery | EAPI | `/playlist/catlist` |
| Catalog details | WEAPI | `/album`, `/album/detail/dynamic`, `/artist/album`, `/artist/mv`, `/song/detail` |
| Catalog details | Default | `/artist/detail`, `/artist/songs`, `/playlist/detail` |
| Catalog details | EAPI | `/song/detail/eapi` |
| Song wiki | Default | `/song/wiki/summary`, `/music/first/listen/info`, `/sheet/list`, `/sheet/preview` |
| Playback and downloads | Default | `/song/music/detail`, `/song/url`, `/song/download/url/v1`, `/song/dynamic/cover`, `/lyric/new` |
| Playback and downloads | XEAPI | `/song/url/v1` |
| Video and MV | WEAPI | `/mv/detail`, `/mv/detail/info`, `/mv/url`, `/video/detail`, `/video/detail/info`, `/video/url` |
| Radio and FM | WEAPI | `/dj/catelist`, `/dj/toplist`, `/dj/category/recommend`, `/dj/radio/hot`, `/dj/recommend/type`, `/dj/detail`, `/dj/program`, `/dj/program/detail`, `/personal_fm`, `/fm_trash` |
| Comments | Default | `/comment/new`, `/hug/comment`, `/comment/hug/list` |
| Comments | WEAPI | `/comment/hot`, `/resource/like` |
| Login and account | Default | `/login/qr/key`, `/login/qr/check`, `/countries/code/list`, `/login/refresh`, `/logout` |
| Login and account | WEAPI | `/captcha/sent`, `/captcha/verify`, `/login/cellphone`, `/login/status`, `/user/account`, `/user/detail`, `/user/subcount` |
| Collections and recommendations | WEAPI | `/user/playlist`, `/album/sublist`, `/artist/sublist`, `/mv/sublist`, `/dj/sublist`, `/like`, `/album/sub`, `/artist/sub`, `/mv/sub`, `/dj/sub`, `/recommend/songs`, `/recommend/songs/dislike` |
| Collections and recommendations | Default | `/likelist`, `/playmode/intelligence/list` |
| Collections and recommendations | EAPI | `/playlist/subscribe` |
| Playlist editing | WEAPI | `/playlist/create`, `/playlist/delete` |
| Playlist editing | Default | `/playlist/update`, `/playlist/privacy`, `/playlist/tracks`, `/song/order/update` |
| Cloud and scrobbling | WEAPI | `/user/cloud`, `/user/cloud/del`, `/cloud/match` |
| Cloud and scrobbling | EAPI | `/cloud/import/check`, `/cloud/import`, `/scrobble` |

## Browser request contract

- The Next.js gateway supports GET and POST and returns `Cache-Control: no-store`. The browser sends `credentials: omit` and places authenticated session values in the URL-encoded or multipart `cookie` form field. Explicit cookie strings take precedence, including on requests marked `noCookie`. An explicit empty cookie suppresses the active account.
- The client reads `/playlist/detail` once per playlist load, reuses embedded tracks, and requests missing IDs in batches of up to 500. Each batch sends POST `/song/detail/eapi` with comma-separated IDs in the `ids` form field and maps to one EAPI request to `/api/v3/song/detail`. The client assembles the results in `playlist.trackIds` order. The previous composite route `/playlist/track/all` has been removed. General song details use WEAPI `/song/detail`, with `ids` in the POST form for batch detail or the GET query for single-song detail.
- The client sends POST `/playlist/tracks` with `pid`, `tracks`, and `op`, and POST `/song/order/update` with `pid` and a JSON array string in `ids`. `/playlist/tracks` wraps accepted first responses in HTTP 200 with `{ status, body }`. If Axios rejects the first response and its body contains numeric `code: 512`, the gateway makes one retry on the same upstream path with the ID list repeated and returns that attempt's status and body.
- Cloud import reads the source file metadata from `/song/url/v1`, then sends POST `/cloud/import/check` with form fields `md5`, `bitrate` (kbps), `fileSize`, and `id` when available. The check maps the upstream song ID to `data.songId` as a string on success. The client requires a usable song ID before sending POST `/cloud/import` with `songId`, `bitrate`, `song`, and `fileType` in the form. Optional `artist` and `album` default to `未知`. Each POST requires a nonblank `MUSIC_U` in the `cookie` form field and returns HTTP 401 before forwarding if it is missing. NetEase evaluates account permissions. Each authenticated POST maps to one upstream request.
- At the playback threshold, the client sends POST `/scrobble` with `action=startplay`. After it succeeds, the client sends POST `/scrobble` with `action=play`. Both forms include `id` and `sourceid`, and `play` also includes `time` in integer seconds. Each POST sends one EAPI log and returns its upstream response. If `play` fails, the client can retry that stage after a delay while retaining the successful `startplay` result for the current playback.
- The gateway accepts input from both the query and body, with body values taking precedence on collisions.
- Anonymous browsing and UID mode retain public reads. QR, country codes, SMS and phone authentication exclude the active account. QR polling sends its key in an anonymous POST body. SMS delivery, SMS verification and phone login send phone and verification fields in anonymous POST bodies. Session verification, refresh and logout can carry an explicit session independently of the active account.
- The gateway preserves upstream HTTP status and JSON unless the route defines its own response mapping. Catalog requests reject numeric application codes besides 0 and 200. Library requests validate the application result, including the nested result returned by `/playlist/tracks`. QR polling consumes codes 800–803 as JSON in successful HTTP responses. Login and refresh read the cookie string in the JSON body. The gateway leaves browser cookie storage untouched.
- Keep `timestamp` passthrough, caller cancellation and the 15-second browser deadline. IP settings emit `realIP` when specified and `randomCNIP=true` for the automatic setting.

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

- The local trial sends all server-side NetEase API requests through `https://interface3.music.163.com`, including XEAPI public-key discovery, guest registration and scrobbling. Each route retains its WEAPI, EAPI or XEAPI protocol. The browser plays audio from the CDN URL returned by NetEase and encodes the NetEase login page URL in the QR code.
- Isolated anonymous checks against the fixed host resolved the XEAPI public key and a standard playback URL with `md5`, `size`, `type`, and `br`. Search worked over EAPI and XEAPI, hot search over WEAPI and EAPI, and lyrics, playlist detail and QR key retrieval over EAPI.
- Anonymous high-quality requests for four public tracks returned three 320 kbps MP3s and one 128 kbps trial. Guest registration returned `MUSIC_A` in one run and omitted it in another. The anonymous cloud list returned code `301`, and the cloud import check returned code `-460` in both the fixed-host trial and a separate `interfacepc` comparison.
- Fixtures cover cloud import writes and scrobble request behavior. Authenticated login completion, playback quality, cloud access and import writes, and live scrobble acceptance remain unverified for the fixed host.
- Release the browser bundle and `/api/netease` handler together so playlist loads, cloud imports, and scrobbling use matching request contracts.
- The Enhanced transport reference is in `util/option.js`, `util/request.js`, `util/crypto.js`, `util/index.js` and `util/config.json`. XEAPI in the Next.js transport uses the upstream public key and fresh per-request key material. Live playback URL resolution succeeded through `/song/url/v1`. Reuse of a negotiated account session is outside the current implementation.
- The Next.js gateway sends playlist subscription as an authenticated EAPI request. Enhanced 4.40.1 includes token-aware handling through an SDK that executes in an emulated browser. That challenge handling is outside the current implementation. Playlist subscription with a real account remains unverified when the upstream service requires the challenge.

Existing browser coverage is under `tests/e2e`; the client request unit tests live in `src/lib/netease.test.ts`. Browser fixture coverage and the route inventory should be paired with integration checks of the API handler against mocked upstream responses before live smoke testing.
