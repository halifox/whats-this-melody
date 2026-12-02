import { NeteaseRequestError } from './request-error'
import type { NeteaseRequestInterceptor } from './routes'

const decimalId = /^(?:0|[1-9]\d*)$/

function invalidId() {
  return new NeteaseRequestError(400, { code: 400, message: 'Invalid music resource ID' })
}

function serializeSongIds(value: string | undefined): string {
  const ids = value?.trim().split(/\s*,\s*/)
  if (!ids?.every((id) => decimalId.test(id))) throw invalidId()
  // Serialize decimal IDs as JSON numbers without a lossy Number conversion.
  return '[' + ids.map((id) => `{"id":${id}}`).join(',') + ']'
}

export const catalogInterceptors = {
  '/cloudsearch': (config, { keywords, type, limit, offset }) => {
    config.url = '/api/cloudsearch/pc'
    config.data = {
      s: keywords, type: type || 1, limit: limit || 30, offset: offset || 0, total: true,
    }
    config.neteaseProtocol.protocol = 'eapi'
  },
  '/search/default': (config) => {
    config.url = '/api/search/defaultkeyword/get'
    config.neteaseProtocol.protocol = 'eapi'
  },
  '/search/hot/detail': (config) => {
    config.url = '/api/hotsearchlist/get'
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/search/suggest': (config, { keywords, type }) => {
    config.url = type === 'mobile' ? '/api/search/suggest/keyword' : '/api/search/suggest/web'
    config.data = { s: keywords || '' }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/search/multimatch': (config, { type, keywords }) => {
    config.url = '/api/search/suggest/multimatch'
    config.data = {
      type: type || 1, s: keywords || '',
    }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/personalized': (config, { limit }) => {
    config.url = '/api/personalized/playlist'
    config.data = {
      limit: limit || 30, total: true, n: 1000,
    }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/personalized/mv': (config) => {
    config.url = '/api/personalized/mv'
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/personalized/newsong': (config, { limit, areaId }) => {
    config.url = '/api/personalized/newsong'
    config.data = {
      type: 'recommend', limit: limit || 10, areaId: areaId || 0,
    }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/personalized/djprogram': (config) => {
    config.url = '/api/personalized/djprogram'
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/personalized/privatecontent': (config) => {
    config.url = '/api/personalized/privatecontent'
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/recommend/resource': (config) => {
    config.url = '/api/v1/discovery/recommend/resource'
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/top/artists': (config, { limit, offset }) => {
    config.url = '/api/artist/top'
    config.data = {
      limit: limit || 50, offset: offset || 0, total: true,
    }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/top/song': (config, { type }) => {
    config.url = '/api/v1/discovery/new/songs'
    config.data = { areaId: type || 0, total: true }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/album/new': (config, { area, cat, limit, offset }) => {
    config.url = '/api/album/new'
    config.data = {
      area: area || cat || 'ALL', limit: limit || 30, offset: offset || 0, total: true,
    }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/album': (config, { id }) => {
    if (!id || !/^\d+$/.test(id)) throw invalidId()
    config.url = `/api/v1/album/${id}`
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/album/detail/dynamic': (config, { id }) => {
    config.url = '/api/album/detail/dynamic'
    config.data = { id }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/artist/detail': (config, { id }) => {
    config.url = '/api/artist/head/info/get'
    config.data = { id }
    config.neteaseProtocol.protocol = 'eapi'
  },
  '/artist/songs': (config, { id, order, offset, limit }) => {
    config.url = '/api/v1/artist/songs'
    config.data = {
      id, private_cloud: 'true', work_type: 1, order: order || 'hot', offset: offset || 0, limit: limit || 100,
    }
    config.neteaseProtocol.protocol = 'eapi'
  },
  '/artist/album': (config, { id, limit, offset }) => {
    if (!id || !/^\d+$/.test(id)) throw invalidId()
    config.url = `/api/artist/albums/${id}`
    config.data = { limit: limit || 30, offset: offset || 0, total: true }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/artist/mv': (config, { id, limit, offset }) => {
    config.url = '/api/artist/mvs'
    config.data = { artistId: id, limit, offset, total: true }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/artist/list': (config, { initial, offset, limit, type, area }) => {
    config.url = '/api/v1/artist/list'
    config.data = {
      initial: initial && Number.isNaN(Number(initial)) ? initial.toUpperCase().charCodeAt(0) : initial,
      offset: offset || 0, limit: limit || 30, total: true, type: type || '1', area,
    }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/toplist': (config) => {
    config.url = '/api/toplist'
    config.neteaseProtocol.protocol = 'eapi'
  },
  '/toplist/detail': (config) => {
    config.url = '/api/toplist/detail'
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/playlist/detail': (config, { id, s }) => {
    if (!id || !decimalId.test(id)) throw invalidId()
    config.url = '/api/v6/playlist/detail'
    config.data = { id, n: 100000, s: s || 8 }
    config.neteaseProtocol.protocol = 'eapi'
    config.neteaseProtocol.preserveResourceIds = true
  },
  '/playlist/catlist': (config) => {
    config.url = '/api/playlist/catalogue'
    config.neteaseProtocol.protocol = 'eapi'
  },
  '/playlist/highquality/tags': (config) => {
    config.url = '/api/playlist/highquality/tags'
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/top/playlist': (config, { cat, order, limit, offset }) => {
    config.url = '/api/playlist/list'
    config.data = {
      cat: cat || '全部', order: order || 'hot', limit: limit || 50, offset: offset || 0, total: true,
    }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/top/playlist/highquality': (config, { cat, limit, before }) => {
    config.url = '/api/playlist/highquality/list'
    config.data = {
      cat: cat || '全部', limit: limit || 50, lasttime: before || 0, total: true,
    }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/song/detail': (config, { ids }) => {
    config.url = '/api/v3/song/detail'
    config.data = { c: serializeSongIds(ids) }
    config.neteaseProtocol.protocol = 'weapi'
  },
  '/song/detail/eapi': (config, { ids }) => {
    config.url = '/api/v3/song/detail'
    config.data = { c: serializeSongIds(ids) }
    config.neteaseProtocol.protocol = 'eapi'
    config.neteaseProtocol.preserveResourceIds = true
  },
  '/song/wiki/summary': (config, { id }) => {
    config.url = '/api/song/play/about/block/page'
    config.data = { songId: id }
    config.neteaseProtocol.protocol = 'eapi'
  },
  '/music/first/listen/info': (config, { id }) => {
    config.url = '/api/content/activity/music/first/listen/info'
    config.data = { songId: id }
    config.neteaseProtocol.protocol = 'eapi'
  },
  '/sheet/list': (config, { id, ab }) => {
    config.url = '/api/music/sheet/list/v1'
    config.data = { id, abTest: ab || 'b' }
    config.neteaseProtocol.protocol = 'eapi'
  },
  '/sheet/preview': (config, { id }) => {
    config.url = '/api/music/sheet/preview/info'
    config.data = { id }
    config.neteaseProtocol.protocol = 'eapi'
  },
} satisfies Record<string, NeteaseRequestInterceptor>
