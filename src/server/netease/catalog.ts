import { describeRequest, neteaseConfig, upstreamResult, type Endpoint, type EndpointInput, type EndpointWorkflow, type RequestEndpoint } from './endpoint'
import { neteaseAxios as axios } from './transport'

type Params = EndpointInput['params']
type Data = Record<string, string | number | boolean | undefined>

function invalidId() {
  return { status: 400, body: { code: 400, message: 'Invalid music resource ID' } }
}

function readById(path: string, data: (params: Params) => Data = () => ({})): RequestEndpoint {
  return ({ params }) => {
    if (!params.id || !/^\d+$/.test(params.id)) return invalidId()
    return { path: `${path}/${params.id}`, data: data(params), protocol: { protocol: 'weapi' } }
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

const allPlaylistTracks: EndpointWorkflow = async (input) => {
  const { params } = input
  const config = neteaseConfig(input, { protocol: 'eapi' })
  const playlist = await axios.post<{ playlist?: { trackIds?: { id: unknown }[] } } | null>(
    '/api/v6/playlist/detail', playlistDetail(params), config,
  )
  const tracks = playlist.data?.playlist?.trackIds
  if (!Array.isArray(tracks)) return upstreamResult(playlist)

  const offset = Number.parseInt(params.offset ?? '') || 0
  const limit = Number.parseInt(params.limit ?? '') || 1000
  const ids = tracks.slice(offset, offset + limit).map((track) => track.id).filter(decimalId)
  return upstreamResult(await axios.post<unknown>('/api/v3/song/detail', { c: songIds(ids) }, config))
}

const songDetail: RequestEndpoint = ({ params }) => {
  const ids = params.ids?.trim().split(/\s*,\s*/)
  if (!ids?.every(decimalId)) return invalidId()
  return { path: '/api/v3/song/detail', data: { c: songIds(ids) }, protocol: { protocol: 'weapi' } }
}

function normalizeAvatarIds(body: unknown) {
  if (body === undefined) return body
  return JSON.parse(JSON.stringify(body).replace(/"avatarImgId_str":/g, '"avatarImgIdStr":')) as unknown
}

export const catalogEndpoints = {
  '/cloudsearch': describeRequest('/api/cloudsearch/pc', 'eapi', ({ keywords, type, limit, offset }) => ({
    s: keywords, type: type || 1, limit: limit || 30, offset: offset || 0, total: true,
  })),
  '/search/default': describeRequest('/api/search/defaultkeyword/get'),
  '/search/hot/detail': describeRequest('/api/hotsearchlist/get', 'weapi'),
  '/search/suggest': ({ params }) => ({
    path: params.type === 'mobile' ? '/api/search/suggest/keyword' : '/api/search/suggest/web',
    data: { s: params.keywords || '' },
    protocol: { protocol: 'weapi' },
  }),
  '/search/multimatch': describeRequest('/api/search/suggest/multimatch', 'weapi', ({ type, keywords }) => ({
    type: type || 1, s: keywords || '',
  })),
  '/personalized': describeRequest('/api/personalized/playlist', 'weapi', ({ limit }) => ({
    limit: limit || 30, total: true, n: 1000,
  })),
  '/personalized/mv': describeRequest('/api/personalized/mv', 'weapi'),
  '/personalized/newsong': describeRequest('/api/personalized/newsong', 'weapi', ({ limit, areaId }) => ({
    type: 'recommend', limit: limit || 10, areaId: areaId || 0,
  })),
  '/personalized/djprogram': describeRequest('/api/personalized/djprogram', 'weapi'),
  '/personalized/privatecontent': describeRequest('/api/personalized/privatecontent', 'weapi'),
  '/recommend/resource': describeRequest('/api/v1/discovery/recommend/resource', 'weapi'),
  '/top/artists': describeRequest('/api/artist/top', 'weapi', ({ limit, offset }) => ({
    limit: limit || 50, offset: offset || 0, total: true,
  })),
  '/top/song': describeRequest('/api/v1/discovery/new/songs', 'weapi', ({ type }) => ({ areaId: type || 0, total: true })),
  '/album/new': describeRequest('/api/album/new', 'weapi', ({ area, cat, limit, offset }) => ({
    area: area || cat || 'ALL', limit: limit || 30, offset: offset || 0, total: true,
  })),
  '/album': readById('/api/v1/album'),
  '/album/detail/dynamic': describeRequest('/api/album/detail/dynamic', 'weapi', ({ id }) => ({ id })),
  '/artist/detail': describeRequest('/api/artist/head/info/get', 'eapi', ({ id }) => ({ id })),
  '/artist/songs': describeRequest('/api/v1/artist/songs', 'eapi', ({ id, order, offset, limit }) => ({
    id, private_cloud: 'true', work_type: 1, order: order || 'hot', offset: offset || 0, limit: limit || 100,
  })),
  '/artist/album': readById('/api/artist/albums', ({ limit, offset }) => ({
    limit: limit || 30, offset: offset || 0, total: true,
  })),
  '/artist/mv': describeRequest('/api/artist/mvs', 'weapi', ({ id, limit, offset }) => ({ artistId: id, limit, offset, total: true })),
  '/artist/list': describeRequest('/api/v1/artist/list', 'weapi', ({ initial, offset, limit, type, area }) => ({
    initial: initial && Number.isNaN(Number(initial)) ? initial.toUpperCase().charCodeAt(0) : initial,
    offset: offset || 0, limit: limit || 30, total: true, type: type || '1', area,
  })),
  '/toplist': describeRequest('/api/toplist'),
  '/toplist/detail': describeRequest('/api/toplist/detail', 'weapi'),
  '/playlist/detail': describeRequest('/api/v6/playlist/detail', 'eapi', playlistDetail),
  '/playlist/track/all': allPlaylistTracks,
  '/playlist/catlist': describeRequest('/api/playlist/catalogue'),
  '/playlist/highquality/tags': describeRequest('/api/playlist/highquality/tags', 'weapi'),
  '/top/playlist': ({ params: { cat, order, limit, offset } }) => ({
    path: '/api/playlist/list',
    data: { cat: cat || '全部', order: order || 'hot', limit: limit || 50, offset: offset || 0, total: true },
    protocol: { protocol: 'weapi' },
    mapBody: ({ data }) => normalizeAvatarIds(data),
    mapErrorBody: normalizeAvatarIds,
  }),
  '/top/playlist/highquality': describeRequest('/api/playlist/highquality/list', 'weapi', ({ cat, limit, before }) => ({
    cat: cat || '全部', limit: limit || 50, lasttime: before || 0, total: true,
  })),
  '/song/detail': songDetail,
  '/song/wiki/summary': describeRequest('/api/song/play/about/block/page', 'eapi', ({ id }) => ({ songId: id })),
  '/music/first/listen/info': describeRequest('/api/content/activity/music/first/listen/info', 'eapi', ({ id }) => ({ songId: id })),
  '/sheet/list': describeRequest('/api/music/sheet/list/v1', 'eapi', ({ id, ab }) => ({ id, abTest: ab || 'b' })),
  '/sheet/preview': describeRequest('/api/music/sheet/preview/info', 'eapi', ({ id }) => ({ id })),
} satisfies Record<string, Endpoint>
