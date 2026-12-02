import { md5 } from 'js-md5'
import { externalHttp, okStatus } from '@/lib/browser-http'
import { getPreferences, updatePreferences } from './preferences'

export class LastfmError extends Error {
  readonly code: number

  constructor(code: number, message: string) {
    super(message)
    this.code = code
  }
}

type Credentials = { apiKey: string; apiSecret: string }

export async function lastfmRequest<T>(credentials: Credentials, method: string, params: Record<string, string>, post = false): Promise<T> {
  const fields: Record<string, string> = { ...params, method, api_key: credentials.apiKey }
  const signature = Object.keys(fields).sort().map((key) => `${key}${fields[key]}`).join('')
  const data = new URLSearchParams({ ...fields, api_sig: md5(signature + credentials.apiSecret), format: 'json' })
  const url = new URL('https://ws.audioscrobbler.com/2.0/')
  if (!post) url.search = data.toString()
  const response = await externalHttp(url, {
    method: post ? 'POST' : 'GET',
    data: post ? data : undefined,
    headers: post ? { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' } : undefined,
    signal: AbortSignal.timeout(15_000),
    credentials: 'same-origin',
  })
  const payload: unknown = JSON.parse(response.data)
  if (payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'number') {
    const message = 'message' in payload && typeof payload.message === 'string' ? payload.message : 'Last.fm 请求失败'
    throw new LastfmError(payload.error, message)
  }
  if (!okStatus(response.status)) throw new LastfmError(response.status, `Last.fm 请求失败 (${response.status})`)
  return payload as T
}

export function scrobbleThreshold(duration: number) {
  return duration > 30 ? Math.min(240, duration / 2) : Infinity
}

export function disconnectLastfm() {
  updatePreferences({ lastfm: { ...getPreferences().lastfm, sessionKey: '', username: '' } })
}
