import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastfmAxios as axios } from '@/lib/browser-http'
import { LastfmError, lastfmUrl, scrobbleThreshold, signLastfmParams } from './lastfm'

afterEach(() => vi.unstubAllGlobals())

describe('Last.fm reporting', () => {
  it('signs writes and uses a form-encoded POST', async () => {
    const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => Response.json({ ok: true }))
    vi.stubGlobal('fetch', fetch)
    const data = signLastfmParams({ apiKey: 'key', apiSecret: 'secret' }, 'track.scrobble', { track: '夜曲', sk: 'session' })
    await expect(axios.post(lastfmUrl, data)).resolves.toMatchObject({ data: { ok: true } })
    const [request] = fetch.mock.calls[0]
    expect(request.method).toBe('POST')
    expect(request.credentials).toBe('same-origin')
    const body = new URLSearchParams(await request.text())
    expect(body.get('track')).toBe('夜曲')
    expect(body.get('api_sig')).toMatch(/^[a-f0-9]{32}$/)
    expect(body.toString()).not.toContain('secret')
  })

  it('preserves the service error code in a valid HTTP error payload', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 9, message: 'Invalid session' }, { status: 401 })))

    await expect(axios.get(lastfmUrl)).rejects.toMatchObject({ code: 9, message: 'Invalid session' })
    await expect(axios.get(lastfmUrl)).rejects.toBeInstanceOf(LastfmError)
  })

  it('propagates the parser error for an invalid HTTP error payload', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Unauthorized</html>', { status: 401 })))

    await expect(axios.get(lastfmUrl)).rejects.toBeInstanceOf(SyntaxError)
  })

  it('enforces the minimum playable duration and reporting threshold', () => {
    expect(scrobbleThreshold(30)).toBe(Infinity)
    expect(scrobbleThreshold(180)).toBe(90)
    expect(scrobbleThreshold(900)).toBe(240)
  })
})
