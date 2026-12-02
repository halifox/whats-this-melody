import { beforeEach, expect, test, vi } from 'vitest'
import type { EndpointInput } from './endpoint'
import { axiosReply, axiosRejection, runEndpoint } from "./route-test-fixtures"
import { neteaseAxios } from "./transport"

const upstream = vi.spyOn(neteaseAxios, "post")
const signal = expect.any(AbortSignal)
const cookie = 'MUSIC_U=example'
const clientIp = '203.0.113.4'
const call = (path: string, params: EndpointInput['params'] = {}) => runEndpoint(path, params, cookie, clientIp)

beforeEach(() => {
  upstream.mockReset()
  upstream.mockResolvedValue(axiosReply({ code: 200 }))
})

test('requests playlist tracks in the selected window in upstream order', async () => {
  const response = { status: 200, body: { code: 200, songs: [{ id: 9 }], privileges: [] } }
  upstream
    .mockResolvedValueOnce(axiosReply({
      playlist: { trackIds: [{ id: 3 }, { id: '9007199254740993' }, { id: 9 }, { id: 6 }] },
    }))
    .mockResolvedValueOnce(axiosReply(response.body))

  await expect(call('/playlist/track/all', { id: '17', offset: '1', limit: '2' })).resolves.toEqual(response)
  expect(upstream.mock.calls).toEqual([
    ['/api/v6/playlist/detail', { id: '17', n: 100000, s: 8 }, { signal, neteaseProtocol: { protocol: 'eapi', cookie, clientIp } }],
    ['/api/v3/song/detail', { c: '[{"id":9007199254740993},{"id":9}]' }, { signal, neteaseProtocol: { protocol: 'eapi', cookie, clientIp } }],
  ])
})

test('passes an upstream playlist error through without requesting song details', async () => {
  const response = { status: 403, body: { code: 403, message: 'Private playlist' } }
  upstream.mockRejectedValueOnce(axiosRejection(response.body, response.status))

  await expect(call('/playlist/track/all', { id: '17' })).resolves.toEqual(response)
  expect(upstream).toHaveBeenCalledTimes(1)
})

test('uses WEAPI for direct song detail and preserves IDs from the client', async () => {
  await call('/song/detail', { ids: ' 347230,  9007199254740993 ' })
  expect(upstream).toHaveBeenCalledWith(
    '/api/v3/song/detail',
    { c: '[{"id":347230},{"id":9007199254740993}]' },
    { signal, neteaseProtocol: { protocol: 'weapi', cookie, clientIp } },
  )
})

test('rejects nonnumeric song IDs before embedding them in upstream JSON', async () => {
  await expect(call('/song/detail', { ids: '1}, {"id":2' })).resolves.toMatchObject({ status: 400 })
  expect(upstream).not.toHaveBeenCalled()
})

test('translates the discovery album region and converts artist initials to uppercase character codes', async () => {
  await call('/album/new', { cat: 'KR', limit: '20' })
  await call('/artist/list', { initial: 'y', area: '7' })
  expect(upstream.mock.calls).toEqual([
    ['/api/album/new', { area: 'KR', limit: '20', offset: 0, total: true }, { signal, neteaseProtocol: { protocol: 'weapi', cookie, clientIp } }],
    ['/api/v1/artist/list', { initial: 89, offset: 0, limit: 30, total: true, type: '1', area: '7' }, { signal, neteaseProtocol: { protocol: 'weapi', cookie, clientIp } }],
  ])
})

test('uses keyword suggestions for the mobile autocomplete', async () => {
  await call('/search/suggest', { keywords: '周杰伦', type: 'mobile' })
  expect(upstream).toHaveBeenCalledWith('/api/search/suggest/keyword', { s: '周杰伦' }, { signal, neteaseProtocol: { protocol: 'weapi', cookie, clientIp } })
})

test('normalizes playlist creator avatar ID field names', async () => {
  upstream.mockResolvedValueOnce(axiosReply({ playlists: [{ creator: { avatarImgId_str: '123', nickname: 'avatarImgId_str' } }] }, 200, ['x=y']))

  await expect(call('/top/playlist')).resolves.toEqual({
    status: 200,
    body: { playlists: [{ creator: { avatarImgIdStr: '123', nickname: 'avatarImgId_str' } }] },
  })
})
