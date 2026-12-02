import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { lastfmAxios as axios } from '@/lib/browser-http'
import { disconnectLastfm, LastfmError, lastfmUrl, signLastfmParams } from './lastfm'
import { getPreferences, updatePreferences, usePreferences } from './preferences'
import type { Preferences } from './preferences'

function changeLastfm(patch: Partial<Preferences['lastfm']>) {
  updatePreferences({ lastfm: { ...getPreferences().lastfm, ...patch } })
}

export function LastfmSettings() {
  const { lastfm } = usePreferences()
  const [token, setToken] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const authorization = new URL('https://www.last.fm/api/auth/')
  authorization.search = new URLSearchParams({ api_key: lastfm.apiKey, token }).toString()

  async function connect() {
    setPending(true)
    setMessage('')
    try {
      if (!token) {
        const { data } = await axios.get<{ token: string }>(lastfmUrl, {
          params: signLastfmParams(lastfm, 'auth.getToken', {}),
        })
        setToken(data.token)
      } else {
        const { data: { session } } = await axios.get<{ session: { key: string; name: string } }>(lastfmUrl, {
          params: signLastfmParams(lastfm, 'auth.getSession', { token }),
        })
        changeLastfm({ sessionKey: session.key, username: session.name })
        setToken('')
        setMessage(`已连接 ${session.name}`)
      }
    } catch (error) {
      setMessage(error instanceof LastfmError && [14, 15].includes(error.code)
        ? '请先在 Last.fm 页面完成授权。'
        : error instanceof Error ? error.message : '无法连接 Last.fm')
    } finally {
      setPending(false)
    }
  }

  return <FieldGroup className="gap-4">
    <Field orientation="horizontal" className="items-center! justify-between gap-3">
      <FieldContent><FieldLabel htmlFor="lastfm-enabled">启用 Last.fm</FieldLabel><FieldDescription className="text-xs">同步正在播放的歌曲和播放记录。</FieldDescription></FieldContent>
      <Switch id="lastfm-enabled" checked={lastfm.enabled} onCheckedChange={(enabled) => changeLastfm({ enabled })} />
    </Field>
    {lastfm.enabled && <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field><FieldLabel htmlFor="lastfm-api-key">API Key</FieldLabel><Input id="lastfm-api-key" value={lastfm.apiKey} disabled={pending || Boolean(lastfm.sessionKey)} spellCheck={false} onChange={(event) => { setToken(''); changeLastfm({ apiKey: event.currentTarget.value.trim() }) }} /></Field>
        <Field><FieldLabel htmlFor="lastfm-api-secret">API Secret</FieldLabel><Input id="lastfm-api-secret" value={lastfm.apiSecret} disabled={pending || Boolean(lastfm.sessionKey)} type="password" autoComplete="off" spellCheck={false} onChange={(event) => { setToken(''); changeLastfm({ apiSecret: event.currentTarget.value.trim() }) }} /></Field>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {lastfm.sessionKey ? <><span className="text-sm">{lastfm.username}</span><Button type="button" variant="outline" onClick={() => { disconnectLastfm(); setMessage('已断开连接') }}>断开连接</Button></> : <>
          {token && <Button render={<a href={authorization.toString()} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>在 Last.fm 授权</Button>}
          <Button type="button" variant={token ? 'outline' : 'default'} disabled={pending || !lastfm.apiKey || !lastfm.apiSecret} onClick={() => void connect()}>{pending ? '正在连接…' : token ? '授权完成，连接账号' : '准备授权'}</Button>
          {!token && <a className="text-sm text-primary underline underline-offset-4" href="https://www.last.fm/api/account/create" target="_blank" rel="noopener noreferrer">创建 Last.fm 应用</a>}
        </>}
      </div>
      {message && <p className="text-sm text-muted-foreground" role="status">{message}</p>}
      <Field orientation="horizontal" className="justify-between gap-3 pt-2"><FieldLabel htmlFor="lastfm-now-playing">同步正在播放状态</FieldLabel><Switch id="lastfm-now-playing" checked={lastfm.nowPlayingEnabled} onCheckedChange={(nowPlayingEnabled) => changeLastfm({ nowPlayingEnabled })} /></Field>
      <Field orientation="horizontal" className="justify-between gap-3"><FieldLabel htmlFor="lastfm-scrobble">记录播放历史（Scrobble）</FieldLabel><Switch id="lastfm-scrobble" checked={lastfm.scrobbleEnabled} onCheckedChange={(scrobbleEnabled) => changeLastfm({ scrobbleEnabled })} /></Field>
    </>}
  </FieldGroup>
}
