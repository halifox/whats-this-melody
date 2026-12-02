import { beforeEach, expect, test, vi } from 'vitest'
import { catalogEndpoints } from './catalog'
import type { EndpointInput } from './endpoint'
import { requestUpstream } from './transport'

vi.mock('./transport', () => ({ requestUpstream: vi.fn() }))

const upstream = vi.mocked(requestUpstream)
const signal = new AbortController().signal
const cookie = 'MUSIC_U=example'
const clientIp = '203.0.113.4'
const input = (params: EndpointInput['params'] = {}): EndpointInput => ({ params, files: {}, cookie, signal, clientIp })

beforeEach(() => {
  upstream.mockReset()
  upstream.mockResolvedValue({ status: 200, body: { code: 200 }, cookies: [] })
})

test('requests playlist tracks in the selected window in upstream order', async () => {
  const response = { status: 200, body: { code: 200, songs: [{ id: 9 }], privileges: [] }, cookies: ['x=y'] }
  upstream
    .mockResolvedValueOnce({
      status: 200,
      body: { playlist: { trackIds: [{ id: 3 }, { id: '9007199254740993' }, { id: 9 }, { id: 6 }] } },
      cookies: [],
    })
    .mockResolvedValueOnce(response)

  await expect(catalogEndpoints['/playlist/track/all'](input({ id: '17', offset: '1', limit: '2' }))).resolves.toBe(response)
  expect(upstream.mock.calls).toEqual([
    ['/api/v6/playlist/detail', { id: '17', n: 100000, s: 8 }, { protocol: 'eapi', cookie, signal, clientIp }],
    ['/api/v3/song/detail', { c: '[{"id":9007199254740993},{"id":9}]' }, { protocol: 'eapi', cookie, signal, clientIp }],
  ])
})

test('passes an upstream playlist error through without requesting song details', async () => {
  const response = { status: 403, body: { code: 403, message: 'Private playlist' }, cookies: [] }
  upstream.mockResolvedValueOnce(response)

  await expect(catalogEndpoints['/playlist/track/all'](input({ id: '17' }))).resolves.toBe(response)
  expect(upstream).toHaveBeenCalledTimes(1)
})

test('uses WEAPI for direct song detail and preserves IDs from the client', async () => {
  await catalogEndpoints['/song/detail'](input({ ids: ' 347230,  9007199254740993 ' }))
  expect(upstream).toHaveBeenCalledWith(
    '/api/v3/song/detail',
    { c: '[{"id":347230},{"id":9007199254740993}]' },
    { protocol: 'weapi', cookie, signal, clientIp },
  )
})

test('rejects nonnumeric song IDs before embedding them in upstream JSON', async () => {
  await expect(catalogEndpoints['/song/detail'](input({ ids: '1}, {"id":2' }))).resolves.toMatchObject({ status: 400 })
  expect(upstream).not.toHaveBeenCalled()
})

test('translates the discovery album region and converts artist initials to uppercase character codes', async () => {
  await catalogEndpoints['/album/new'](input({ cat: 'KR', limit: '20' }))
  await catalogEndpoints['/artist/list'](input({ initial: 'y', area: '7' }))
  expect(upstream.mock.calls).toEqual([
    ['/api/album/new', { area: 'KR', limit: '20', offset: 0, total: true }, { protocol: 'weapi', cookie, signal, clientIp }],
    ['/api/v1/artist/list', { initial: 89, offset: 0, limit: 30, total: true, type: '1', area: '7' }, { protocol: 'weapi', cookie, signal, clientIp }],
  ])
})

test('uses keyword suggestions for the mobile autocomplete', async () => {
  await catalogEndpoints['/search/suggest'](input({ keywords: '周杰伦', type: 'mobile' }))
  expect(upstream).toHaveBeenCalledWith('/api/search/suggest/keyword', { s: '周杰伦' }, { protocol: 'weapi', cookie, signal, clientIp })
})

test('normalizes playlist creator avatar ID field names', async () => {
  upstream.mockResolvedValueOnce({
    status: 200,
    body: { playlists: [{ creator: { avatarImgId_str: '123', nickname: 'avatarImgId_str' } }] },
    cookies: ['x=y'],
  })

  await expect(catalogEndpoints['/top/playlist'](input())).resolves.toEqual({
    status: 200,
    body: { playlists: [{ creator: { avatarImgIdStr: '123', nickname: 'avatarImgId_str' } }] },
    cookies: ['x=y'],
  })
})
