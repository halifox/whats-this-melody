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
  },
  '/search/default': (config) => {
    config.url = '/api/search/defaultkeyword/get'
  },
  '/search/hot/detail': (config) => {
    config.url = '/api/hotsearchlist/get'
  },
  '/search/suggest': (config, { keywords, type }) => {
    config.url = type === 'mobile' ? '/api/search/suggest/keyword' : '/api/search/suggest/web'
    config.data = { s: keywords || '' }
  },
  '/search/multimatch': (config, { type, keywords }) => {
    config.url = '/api/search/suggest/multimatch'
    config.data = {
      type: type || 1, s: keywords || '',
    }
  },
  '/personalized': (config, { limit }) => {
    config.url = '/api/personalized/playlist'
    config.data = {
      limit: limit || 30, total: true, n: 1000,
    }
  },
  '/personalized/mv': (config) => {
    config.url = '/api/personalized/mv'
  },
  '/personalized/newsong': (config, { limit, areaId }) => {
    config.url = '/api/personalized/newsong'
    config.data = {
      type: 'recommend', limit: limit || 10, areaId: areaId || 0,
    }
  },
  '/personalized/djprogram': (config) => {
    config.url = '/api/personalized/djprogram'
  },
  '/personalized/privatecontent': (config) => {
    config.url = '/api/personalized/privatecontent'
  },
  '/recommend/resource': (config) => {
    config.url = '/api/v1/discovery/recommend/resource'
  },
  '/top/artists': (config, { limit, offset }) => {
    config.url = '/api/artist/top'
    config.data = {
      limit: limit || 50, offset: offset || 0, total: true,
    }
  },
  '/top/song': (config, { type }) => {
    config.url = '/api/v1/discovery/new/songs'
    config.data = { areaId: type || 0, total: true }
  },
  '/album/new': (config, { area, cat, limit, offset }) => {
    config.url = '/api/album/new'
    config.data = {
      area: area || cat || 'ALL', limit: limit || 30, offset: offset || 0, total: true,
    }
  },
  '/album': (config, { id }) => {
    if (!id || !/^\d+$/.test(id)) throw invalidId()
    config.url = `/api/v1/album/${id}`
  },
  '/album/detail/dynamic': (config, { id }) => {
    config.url = '/api/album/detail/dynamic'
    config.data = { id }
  },
  '/artist/detail': (config, { id }) => {
    config.url = '/api/artist/head/info/get'
    config.data = { id }
  },
  '/artist/songs': (config, { id, order, offset, limit }) => {
    config.url = '/api/v1/artist/songs'
    config.data = {
      id, private_cloud: 'true', work_type: 1, order: order || 'hot', offset: offset || 0, limit: limit || 100,
    }
  },
  '/artist/album': (config, { id, limit, offset }) => {
    if (!id || !/^\d+$/.test(id)) throw invalidId()
    config.url = `/api/artist/albums/${id}`
    config.data = { limit: limit || 30, offset: offset || 0, total: true }
  },
  '/artist/mv': (config, { id, limit, offset }) => {
    config.url = '/api/artist/mvs'
    config.data = { artistId: id, limit, offset, total: true }
  },
  '/artist/list': (config, { initial, offset, limit, type, area }) => {
    config.url = '/api/v1/artist/list'
    config.data = {
      initial: initial && Number.isNaN(Number(initial)) ? initial.toUpperCase().charCodeAt(0) : initial,
      offset: offset || 0, limit: limit || 30, total: true, type: type || '1', area,
    }
  },
  '/toplist': (config) => {
    config.url = '/api/toplist'
  },
  '/toplist/detail': (config) => {
    config.url = '/api/toplist/detail'
  },
  '/playlist/detail': (config, { id, s }) => {
    if (!id || !decimalId.test(id)) throw invalidId()
    config.url = '/api/v6/playlist/detail'
    config.data = { id, n: 100000, s: s || 8 }
    config.neteaseProtocol.preserveResourceIds = true
  },
  '/playlist/catlist': (config) => {
    config.url = '/api/playlist/catalogue'
  },
  '/playlist/highquality/tags': (config) => {
    config.url = '/api/playlist/highquality/tags'
  },
  '/top/playlist': (config, { cat, order, limit, offset }) => {
    config.url = '/api/playlist/list'
    config.data = {
      cat: cat || '全部', order: order || 'hot', limit: limit || 50, offset: offset || 0, total: true,
    }
  },
  '/top/playlist/highquality': (config, { cat, limit, before }) => {
    config.url = '/api/playlist/highquality/list'
    config.data = {
      cat: cat || '全部', limit: limit || 50, lasttime: before || 0, total: true,
    }
  },
  '/song/detail': (config, { ids }) => {
    config.url = '/api/v3/song/detail'
    config.data = { c: serializeSongIds(ids) }
    config.neteaseProtocol.preserveResourceIds = true
  },
  '/song/wiki/summary': (config, { id }) => {
    config.url = '/api/song/play/about/block/page'
    config.data = { songId: id }
  },
  '/music/first/listen/info': (config, { id }) => {
    config.url = '/api/content/activity/music/first/listen/info'
    config.data = { songId: id }
  },
  '/sheet/list': (config, { id, ab }) => {
    config.url = '/api/music/sheet/list/v1'
    config.data = { id, abTest: ab || 'b' }
  },
  '/sheet/preview': (config, { id }) => {
    config.url = '/api/music/sheet/preview/info'
    config.data = { id }
  },
} satisfies Record<string, NeteaseRequestInterceptor>
