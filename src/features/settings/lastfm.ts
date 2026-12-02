import { md5 } from 'js-md5'
import { getPreferences, updatePreferences } from './preferences'

export { LastfmError } from '@/lib/browser-http'

export const lastfmUrl = 'https://ws.audioscrobbler.com/2.0/'

type Credentials = { apiKey: string; apiSecret: string }

export function signLastfmParams(credentials: Credentials, method: string, params: Record<string, string>) {
  const fields: Record<string, string> = { ...params, method, api_key: credentials.apiKey }
  const signature = Object.keys(fields).sort().map((key) => `${key}${fields[key]}`).join('')
  return new URLSearchParams({ ...fields, api_sig: md5(signature + credentials.apiSecret), format: 'json' })
}

export function scrobbleThreshold(duration: number) {
  return duration > 30 ? Math.min(240, duration / 2) : Infinity
}

export function disconnectLastfm() {
  updatePreferences({ lastfm: { ...getPreferences().lastfm, sessionKey: '', username: '' } })
}
