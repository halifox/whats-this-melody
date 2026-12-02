import type { Endpoint, EndpointInput } from './endpoint'
import { requestUpstream } from './transport'

type Params = EndpointInput['params']
type Data = Record<string, string | number | boolean | undefined>
type Protocol = 'weapi' | 'eapi'

function read(path: string, protocol: Protocol = 'eapi', data: (params: Params) => Data = () => ({})): Endpoint {
  return ({ params, cookie, signal, clientIp }) => requestUpstream(path, data(params), { protocol, cookie, signal, clientIp })
}

function invalidId() {
  return { status: 400, body: { code: 400, message: 'Invalid music resource ID' } }
}

function readById(path: string, data: (params: Params) => Data = () => ({})): Endpoint {
  return async ({ params, cookie, signal, clientIp }) => {
    if (!params.id || !/^\d+$/.test(params.id)) return invalidId()
    return requestUpstream(`${path}/${params.id}`, data(params), { protocol: 'weapi', cookie, signal, clientIp })
  }
}

function playlistDetail({ id, s }: Params): Data {
  return { id, n: 100000, s: s || 8 }
}

function decimalId(value: unknown): value is string | number | bigint {
  return (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint')
    && /^(?:0|[1-9]\d*)$/.test(String(value))
}

function songIds(ids: (string | number | bigint)[]) {
  // Serialize decimal IDs as JSON numbers without a lossy Number conversion.
  return '[' + ids.map((id) => `{"id":${id}}`).join(',') + ']'
}

const allPlaylistTracks: Endpoint = async ({ params, cookie, signal, clientIp }) => {
  const options = { protocol: 'eapi' as const, cookie, signal, clientIp }
  const playlist = await requestUpstream('/api/v6/playlist/detail', playlistDetail(params), options)
  if (playlist.status !== 200) return playlist

  const body = playlist.body as { playlist?: { trackIds?: { id: unknown }[] } } | null
  const tracks = body?.playlist?.trackIds
  if (!Array.isArray(tracks)) return playlist

  const offset = Number.parseInt(params.offset ?? '') || 0
  const limit = Number.parseInt(params.limit ?? '') || 1000
  const ids = tracks.slice(offset, offset + limit).map((track) => track.id).filter(decimalId)
  return requestUpstream('/api/v3/song/detail', { c: songIds(ids) }, options)
}

const songDetail: Endpoint = async ({ params, cookie, signal, clientIp }) => {
  const ids = params.ids?.trim().split(/\s*,\s*/)
  if (!ids?.every(decimalId)) return invalidId()
  return requestUpstream('/api/v3/song/detail', { c: songIds(ids) }, { protocol: 'weapi', cookie, signal, clientIp })
}

const listedPlaylists = read('/api/playlist/list', 'weapi', ({ cat, order, limit, offset }) => ({
  cat: cat || '全部', order: order || 'hot', limit: limit || 50, offset: offset || 0, total: true,
}))

export const catalogEndpoints = {
  '/cloudsearch': read('/api/cloudsearch/pc', 'eapi', ({ keywords, type, limit, offset }) => ({
    s: keywords, type: type || 1, limit: limit || 30, offset: offset || 0, total: true,
  })),
  '/search/default': read('/api/search/defaultkeyword/get'),
  '/search/hot/detail': read('/api/hotsearchlist/get', 'weapi'),
  '/search/suggest': ({ params, cookie, signal, clientIp }) => requestUpstream(
    params.type === 'mobile' ? '/api/search/suggest/keyword' : '/api/search/suggest/web',
    { s: params.keywords || '' },
    { protocol: 'weapi', cookie, signal, clientIp },
  ),
  '/search/multimatch': read('/api/search/suggest/multimatch', 'weapi', ({ type, keywords }) => ({
    type: type || 1, s: keywords || '',
  })),
  '/personalized': read('/api/personalized/playlist', 'weapi', ({ limit }) => ({
    limit: limit || 30, total: true, n: 1000,
  })),
  '/personalized/mv': read('/api/personalized/mv', 'weapi'),
  '/personalized/newsong': read('/api/personalized/newsong', 'weapi', ({ limit, areaId }) => ({
    type: 'recommend', limit: limit || 10, areaId: areaId || 0,
  })),
  '/personalized/djprogram': read('/api/personalized/djprogram', 'weapi'),
  '/personalized/privatecontent': read('/api/personalized/privatecontent', 'weapi'),
  '/recommend/resource': read('/api/v1/discovery/recommend/resource', 'weapi'),
  '/top/artists': read('/api/artist/top', 'weapi', ({ limit, offset }) => ({
    limit: limit || 50, offset: offset || 0, total: true,
  })),
  '/top/song': read('/api/v1/discovery/new/songs', 'weapi', ({ type }) => ({ areaId: type || 0, total: true })),
  '/album/new': read('/api/album/new', 'weapi', ({ area, cat, limit, offset }) => ({
    area: area || cat || 'ALL', limit: limit || 30, offset: offset || 0, total: true,
  })),
  '/album': readById('/api/v1/album'),
  '/album/detail/dynamic': read('/api/album/detail/dynamic', 'weapi', ({ id }) => ({ id })),
  '/artist/detail': read('/api/artist/head/info/get', 'eapi', ({ id }) => ({ id })),
  '/artist/songs': read('/api/v1/artist/songs', 'eapi', ({ id, order, offset, limit }) => ({
    id, private_cloud: 'true', work_type: 1, order: order || 'hot', offset: offset || 0, limit: limit || 100,
  })),
  '/artist/album': readById('/api/artist/albums', ({ limit, offset }) => ({
    limit: limit || 30, offset: offset || 0, total: true,
  })),
  '/artist/mv': read('/api/artist/mvs', 'weapi', ({ id, limit, offset }) => ({ artistId: id, limit, offset, total: true })),
  '/artist/list': read('/api/v1/artist/list', 'weapi', ({ initial, offset, limit, type, area }) => ({
    initial: initial && Number.isNaN(Number(initial)) ? initial.toUpperCase().charCodeAt(0) : initial,
    offset: offset || 0, limit: limit || 30, total: true, type: type || '1', area,
  })),
  '/toplist': read('/api/toplist'),
  '/toplist/detail': read('/api/toplist/detail', 'weapi'),
  '/playlist/detail': read('/api/v6/playlist/detail', 'eapi', playlistDetail),
  '/playlist/track/all': allPlaylistTracks,
  '/playlist/catlist': read('/api/playlist/catalogue'),
  '/playlist/highquality/tags': read('/api/playlist/highquality/tags', 'weapi'),
  '/top/playlist': async (input) => {
    const result = await listedPlaylists(input)
    return { ...result, body: JSON.parse(JSON.stringify(result.body).replace(/"avatarImgId_str":/g, '"avatarImgIdStr":')) }
  },
  '/top/playlist/highquality': read('/api/playlist/highquality/list', 'weapi', ({ cat, limit, before }) => ({
    cat: cat || '全部', limit: limit || 50, lasttime: before || 0, total: true,
  })),
  '/song/detail': songDetail,
  '/song/wiki/summary': read('/api/song/play/about/block/page', 'eapi', ({ id }) => ({ songId: id })),
  '/music/first/listen/info': read('/api/content/activity/music/first/listen/info', 'eapi', ({ id }) => ({ songId: id })),
  '/sheet/list': read('/api/music/sheet/list/v1', 'eapi', ({ id, ab }) => ({ id, abTest: ab || 'b' })),
  '/sheet/preview': read('/api/music/sheet/preview/info', 'eapi', ({ id }) => ({ id })),
} satisfies Record<string, Endpoint>
