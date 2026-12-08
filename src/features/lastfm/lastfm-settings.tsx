import { settingTitle } from '@/features/settings/settings-tabs'
import { useForm, useStore } from '@tanstack/react-form'
import { useEffect, useState } from 'react'
import { z } from 'zod'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Spinner } from '@/components/ui/spinner'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { LastfmError, lastfmAxios as axios } from './client'
import { disconnectLastfm, lastfmUrl, signLastfmParams } from './lastfm'
import { getPreferences, updatePreferences, usePreferences } from '@/features/settings/preferences'
import type { Preferences } from '@/features/settings/preferences'

function changeLastfm(patch: Partial<Preferences['lastfm']>) {
  updatePreferences({ lastfm: { ...getPreferences().lastfm, ...patch } })
}

const credentialsSchema = z.object({
  apiKey: z.string().min(1, '请输入 API Key'),
  apiSecret: z.string().min(1, '请输入 API Secret'),
})
const credentialFields = [
  { name: 'apiKey', id: 'lastfm-api-key', label: 'API Key', type: 'text' },
  { name: 'apiSecret', id: 'lastfm-api-secret', label: 'API Secret', type: 'password', autoComplete: 'off' },
] as const

export function LastfmSettings() {
  const { lastfm } = usePreferences()
  const [authorizationRequest, setAuthorizationRequest] = useState<{
    token: string
    credentials: z.infer<typeof credentialsSchema>
  }>()
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  const token = authorizationRequest &&
    authorizationRequest.credentials.apiKey === lastfm.apiKey &&
    authorizationRequest.credentials.apiSecret === lastfm.apiSecret ? authorizationRequest.token : ''
  const authorization = new URL('https://www.last.fm/api/auth/')
  authorization.search = new URLSearchParams({ api_key: lastfm.apiKey, token }).toString()

  const form = useForm({
    defaultValues: { apiKey: lastfm.apiKey, apiSecret: lastfm.apiSecret },
    validators: { onSubmit: credentialsSchema },
    onSubmit: ({ value }) => connect(value),
  })
  const pending = useStore(form.store, (state) => state.isSubmitting)

  useEffect(() => {
    if (form.state.values.apiKey !== lastfm.apiKey || form.state.values.apiSecret !== lastfm.apiSecret) {
      form.reset({ apiKey: lastfm.apiKey, apiSecret: lastfm.apiSecret })
    }
  }, [form, lastfm.apiKey, lastfm.apiSecret])

  async function connect(credentials: z.infer<typeof credentialsSchema>) {
    if (lastfm.sessionKey) return
    setMessage('')
    setFailed(false)
    try {
      if (!token) {
        const { data } = await axios.get<{ token: string }>(lastfmUrl, {
          params: signLastfmParams(credentials, 'auth.getToken', {}),
        })
        setAuthorizationRequest({ token: data.token, credentials })
      } else {
        const { data: { session } } = await axios.get<{ session: { key: string; name: string } }>(lastfmUrl, {
          params: signLastfmParams(credentials, 'auth.getSession', { token }),
        })
        changeLastfm({ sessionKey: session.key, username: session.name })
        setAuthorizationRequest(undefined)
        setMessage(`已连接 ${session.name}`)
      }
    } catch (error) {
      setFailed(true)
      setMessage(error instanceof LastfmError && [14, 15].includes(error.code)
        ? '请先在 Last.fm 页面完成授权。'
        : error instanceof Error ? error.message : '无法连接 Last.fm')
    }
  }

  return <FieldGroup>
    <Field orientation="horizontal" data-setting-id="network-lastfm" data-setting-name={settingTitle('network-lastfm')}>
      <FieldContent><FieldLabel htmlFor="lastfm-enabled">启用 Last.fm</FieldLabel><FieldDescription id="lastfm-enabled-description">同步正在播放的歌曲和播放记录。</FieldDescription></FieldContent>
      <Switch id="lastfm-enabled" aria-describedby="lastfm-enabled-description" checked={lastfm.enabled} onCheckedChange={(enabled) => changeLastfm({ enabled })} />
    </Field>
    {lastfm.enabled && <>
      <form onSubmit={(event) => {
        event.preventDefault()
        if (!form.state.isSubmitting) void form.handleSubmit()
      }}>
        <FieldGroup>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            {credentialFields.map(({ name, id, label, ...inputProps }) => (
              <form.Field key={name} name={name} listeners={{ onChange: ({ value }) => {
                setAuthorizationRequest(undefined)
                changeLastfm({ [name]: value })
              } }}>
                {(field) => {
                  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
                  const disabled = pending || Boolean(lastfm.sessionKey)
                  return (
                    <Field data-invalid={invalid} data-disabled={disabled}>
                      <FieldLabel htmlFor={id}>{label}</FieldLabel>
                      <Input
                        {...inputProps}
                        id={id}
                        name={field.name}
                        value={field.state.value}
                        disabled={disabled}
                        spellCheck={false}
                        onChange={(event) => field.handleChange(event.currentTarget.value.trim())}
                        onBlur={field.handleBlur}
                        aria-invalid={invalid}
                        aria-describedby={invalid ? id + '-error' : undefined}
                      />
                      {invalid && <FieldError id={id + '-error'} errors={field.state.meta.errors} />}
                    </Field>
                  )
                }}
              </form.Field>
            ))}
          </FieldGroup>
          <div className="flex flex-wrap items-center gap-2">
            {lastfm.sessionKey ? <><Badge variant="secondary">{lastfm.username}</Badge><Button type="button" variant="outline" onClick={() => { disconnectLastfm(); setFailed(false); setMessage('已断开连接') }}>断开连接</Button></> : <>
              {token && <a className={buttonVariants()} href={authorization.toString()} target="_blank" rel="noopener noreferrer">在 Last.fm 授权</a>}
              <Button type="submit" variant={token ? 'outline' : 'default'} disabled={pending || !lastfm.apiKey || !lastfm.apiSecret}>{pending && <Spinner data-icon="inline-start" />}{pending ? '正在连接…' : token ? '授权完成，连接账号' : '准备授权'}</Button>
              {!token && <a className={buttonVariants({ variant: "link" })} href="https://www.last.fm/api/account/create" target="_blank" rel="noopener noreferrer">创建 Last.fm 应用</a>}
            </>}
          </div>
        </FieldGroup>
      </form>
      {message && <Alert role={failed ? "alert" : "status"} variant={failed ? "destructive" : "default"}><AlertDescription>{message}</AlertDescription></Alert>}
      <Field orientation="horizontal" data-setting-name="同步正在播放状态"><FieldLabel htmlFor="lastfm-now-playing">同步正在播放状态</FieldLabel><Switch id="lastfm-now-playing" checked={lastfm.nowPlayingEnabled} onCheckedChange={(nowPlayingEnabled) => changeLastfm({ nowPlayingEnabled })} /></Field>
      <Field orientation="horizontal" data-setting-id="network-scrobble" data-setting-name={settingTitle('network-scrobble')}><FieldLabel htmlFor="lastfm-scrobble">记录播放历史（Scrobble）</FieldLabel><Switch id="lastfm-scrobble" checked={lastfm.scrobbleEnabled} onCheckedChange={(scrobbleEnabled) => changeLastfm({ scrobbleEnabled })} /></Field>
    </>}
  </FieldGroup>
}
