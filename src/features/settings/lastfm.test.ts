import { afterEach, describe, expect, it, vi } from 'vitest'
import { lastfmRequest, scrobbleThreshold } from './lastfm'

afterEach(() => vi.unstubAllGlobals())

describe('Last.fm reporting', () => {
  it('signs writes and uses a form-encoded POST', async () => {
    const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => Response.json({ ok: true }))
    vi.stubGlobal('fetch', fetch)
    await expect(lastfmRequest({ apiKey: 'key', apiSecret: 'secret' }, 'track.scrobble', { track: '夜曲', sk: 'session' }, true)).resolves.toEqual({ ok: true })
    const [request] = fetch.mock.calls[0]
    expect(request.method).toBe('POST')
    expect(request.credentials).toBe('same-origin')
    const body = new URLSearchParams(await request.text())
    expect(body.get('track')).toBe('夜曲')
    expect(body.get('api_sig')).toMatch(/^[a-f0-9]{32}$/)
    expect(body.toString()).not.toContain('secret')
  })

  it('enforces the minimum playable duration and reporting threshold', () => {
    expect(scrobbleThreshold(30)).toBe(Infinity)
    expect(scrobbleThreshold(180)).toBe(90)
    expect(scrobbleThreshold(900)).toBe(240)
  })
})
