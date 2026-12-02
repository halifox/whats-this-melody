import { describeRequest, type EndpointInput, type RequestEndpoint } from './endpoint'
import type { UpstreamProtocol } from './transport'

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

const decimalId = /^(?:0|[1-9]\d*)$/

const playlistDetail: RequestEndpoint = ({ params: { id, s } }) => {
  if (!id || !decimalId.test(id)) return invalidId()
  return { path: '/api/v6/playlist/detail', data: { id, n: 100000, s: s || 8 }, protocol: { protocol: 'eapi', preserveResourceIds: true } }
}

function songDetail(protocol: UpstreamProtocol, preserveResourceIds?: boolean): RequestEndpoint {
  return ({ params }) => {
    const ids = params.ids?.trim().split(/\s*,\s*/)
    if (!ids?.every((id) => decimalId.test(id))) return invalidId()
    // Serialize decimal IDs as JSON numbers without a lossy Number conversion.
    const c = '[' + ids.map((id) => `{"id":${id}}`).join(',') + ']'
    return { path: '/api/v3/song/detail', data: { c }, protocol: { protocol, ...(preserveResourceIds && { preserveResourceIds }) } }
  }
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
  '/playlist/detail': playlistDetail,
  '/playlist/catlist': describeRequest('/api/playlist/catalogue'),
  '/playlist/highquality/tags': describeRequest('/api/playlist/highquality/tags', 'weapi'),
  '/top/playlist': describeRequest('/api/playlist/list', 'weapi', ({ cat, order, limit, offset }) => ({
    cat: cat || '全部', order: order || 'hot', limit: limit || 50, offset: offset || 0, total: true,
  })),
  '/top/playlist/highquality': describeRequest('/api/playlist/highquality/list', 'weapi', ({ cat, limit, before }) => ({
    cat: cat || '全部', limit: limit || 50, lasttime: before || 0, total: true,
  })),
  '/song/detail': songDetail('weapi'),
  '/song/detail/eapi': songDetail('eapi', true),
  '/song/wiki/summary': describeRequest('/api/song/play/about/block/page', 'eapi', ({ id }) => ({ songId: id })),
  '/music/first/listen/info': describeRequest('/api/content/activity/music/first/listen/info', 'eapi', ({ id }) => ({ songId: id })),
  '/sheet/list': describeRequest('/api/music/sheet/list/v1', 'eapi', ({ id, ab }) => ({ id, abTest: ab || 'b' })),
  '/sheet/preview': describeRequest('/api/music/sheet/preview/info', 'eapi', ({ id }) => ({ id })),
} satisfies Record<string, RequestEndpoint>
