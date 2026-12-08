import { useEffect, useRef, useState, type ReactNode } from "react"
import { useForm } from "@tanstack/react-form"
import { z } from "zod"
import { useQuery } from "@tanstack/react-query"
import { CircleAlert } from "lucide-react"
import { QRCodeSVG } from "qrcode.react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent } from "@/components/ui/card"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox"
import { Textarea } from "@/components/ui/textarea"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { cookieLoginSchema, uidSchema, verifyCookieLogin, verifyUidLogin, type LibrarySession, type LoginMode } from "./library-session"

type SaveLogin = (session: LibrarySession) => Promise<void>

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "登录失败，请重试"
}

const qrTips: Record<number, string> = {
  800: "二维码已过期，正在刷新", 801: "请用网易云音乐 App 扫码",
  802: "扫码成功，请在手机上确认", 803: "正在验证登录",
}

interface QRState { key?: string; status: number; nickname?: string; avatarUrl?: string; error?: string }

function secureAvatar(value: unknown) {
  if (typeof value !== "string") return
  const url = URL.parse(value)
  if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password) return
  url.protocol = "https:"
  return url.href
}

function QRLogin({ onLogin }: { onLogin: SaveLogin }) {
  const [qr, setQR] = useState<QRState>({ status: 801 })
  const [attempt, setAttempt] = useState(0)
  const onLoginRef = useRef(onLogin)
  useEffect(() => { onLoginRef.current = onLogin }, [onLogin])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let timer: number | undefined

    async function load() {
      const { data: { data } } = await axios.get<{ data?: { unikey?: string } }>("/login/qr/key", {
        params: { timestamp: Date.now() }, signal, netease: { noCookie: true },
      })
      if (!data?.unikey) throw new Error("获取二维码失败")
      if (signal.aborted) return
      const key = data.unikey
      setQR({ key, status: 801 })
      schedule(key)
    }

    function showError(error: unknown) {
      if (!signal.aborted) setQR((previous) => ({ ...previous, error: errorMessage(error) }))
    }

    function schedule(key: string) {
      timer = window.setTimeout(() => { void check(key).catch(showError) }, 1000)
    }

    async function check(key: string) {
      const { data: response } = await axios.post<{ code: number; cookie?: string; nickname?: string; avatarUrl?: string }>(
        "/login/qr/check", new URLSearchParams({ key }), { signal, netease: { noCookie: true } },
      )
      if (signal.aborted) return
      setQR({
        key,
        status: response.code,
        nickname: response.code === 802 && typeof response.nickname === "string" ? response.nickname : undefined,
        avatarUrl: response.code === 802 ? secureAvatar(response.avatarUrl) : undefined,
      })
      switch (response.code) {
        case 800:
          await load()
          break
        case 801:
        case 802:
          schedule(key)
          break
        case 803: {
          const verified = await verifyCookieLogin(response.cookie ?? "", signal)
          if (!signal.aborted) await onLoginRef.current({ ...verified, mode: "qr", refreshedAt: Date.now() })
          break
        }
        default:
          throw new Error("二维码状态异常")
      }
    }

    void load().catch(showError)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [attempt])

  return <QrLoginCard pending={!qr.key} status={qr.key ? qrTips[qr.status] : "正在获取二维码…"} error={qr.error}
    retry={() => { setQR({ status: 801 }); setAttempt((previous) => previous + 1) }}
    nickname={qr.status === 802 ? qr.nickname : undefined} avatarUrl={qr.status === 802 ? qr.avatarUrl : undefined}>
    {qr.key && <QRCodeSVG className="block size-full rounded-md" value={`https://music.163.com/login?codekey=${qr.key}`} size={176} marginSize={4}
      title="网易云音乐登录二维码" />}
  </QrLoginCard>
}

export function QrLoginCard({ pending, status, error, retry, nickname, avatarUrl, children }: {
  pending: boolean; status: string; error?: string; retry: () => void; nickname?: string; avatarUrl?: string; children?: ReactNode
}) {
  const avatar = secureAvatar(avatarUrl)
  return <Card>
    <CardContent className="flex flex-col items-center gap-3 text-center">
      {(!error || children) && <div className="size-44">{pending ? <Skeleton className="size-full" /> : children}</div>}
      {error ? <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription>
        <AlertAction><Button variant="outline" size="sm" onClick={retry}>重试</Button></AlertAction></Alert>
        : <Alert role="status"><AlertDescription>{status}</AlertDescription></Alert>}
      {(nickname || avatar) && <div className="flex items-center gap-2">
        <Avatar>{avatar && <AvatarImage src={avatar} alt="扫码账号头像" referrerPolicy="no-referrer" />}
          <AvatarFallback aria-hidden>{nickname?.slice(0, 1) || "♪"}</AvatarFallback></Avatar>
        {nickname && <p>{nickname}</p>}
      </div>}
    </CardContent>
  </Card>
}

export function AccountLoginDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>选择登录方式</DialogDescription></DialogHeader>
      {children}
    </DialogContent>
  </Dialog>
}

interface CountryGroup {
  label: string
  countryList: { zh: string; code: string | number }[]
}

const phoneError = "请输入有效的手机号"
const phoneNumberSchema = z.string().regex(/^\d{5,15}$/, phoneError)
const captchaSchema = z.string().regex(/^\d{4,8}$/, "请输入 4–8 位数字验证码")

function PhoneLogin({ onLogin }: { onLogin: SaveLogin }) {
  const [remaining, setRemaining] = useState(0)
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState("")
  const abortRef = useRef<AbortController | null>(null)
  const { data: countries } = useQuery({
    queryKey: ["library-countries"],
    queryFn: ({ signal }) => axios.get<{ data?: CountryGroup[] }>("/countries/code/list", {
      params: { timestamp: Date.now() }, signal, netease: { noCookie: true },
    }).then(({ data }) => data),
    staleTime: Infinity,
  })
  const countryOptions = countries?.data?.length
    ? countries.data.flatMap((group) => group.countryList.map(({ zh, code }) => ({ label: `${zh} (+${code})`, value: String(code) })))
    : [{ label: "中国 (+86)", value: "86" }]
  useEffect(() => () => abortRef.current?.abort(), [])
  useEffect(() => {
    if (remaining <= 0) return
    const timeout = window.setTimeout(() => setRemaining((value) => value - 1), 1000)
    return () => window.clearTimeout(timeout)
  }, [remaining])

  const form = useForm({
    defaultValues: { phone: "", ctcode: "86", captcha: "" },
    onSubmit: async ({ value }) => {
      const controller = new AbortController()
      abortRef.current = controller
      const { signal } = controller
      try {
        const { data: verified } = await axios.post<{ code: number; data?: boolean; message?: string }>(
          "/captcha/verify", new URLSearchParams(value), { signal, netease: { noCookie: true } },
        )
        if (verified.code !== 200 || !verified.data) throw new Error(verified.message || "验证码错误")
        const { data: result } = await axios.post<{ code: number; cookie?: string; message?: string }>(
          "/login/cellphone", new URLSearchParams(value), { signal, netease: { noCookie: true } },
        )
        if (result.code !== 200 || !result.cookie) throw new Error(result.message || "手机号登录失败")
        const account = await verifyCookieLogin(result.cookie, signal)
        if (!signal.aborted) await onLogin({ ...account, mode: "phone", refreshedAt: Date.now() })
      } catch (error) {
        if (!signal.aborted) setMessage(errorMessage(error))
      }
    },
  })

  async function sendCaptcha() {
    if (sending || remaining > 0 || form.state.isSubmitting) return
    setMessage("")
    const { phone, ctcode } = form.state.values
    if ((await form.validateField("phone", "submit")).length) return
    const controller = new AbortController()
    abortRef.current = controller
    const { signal } = controller
    setSending(true)
    try {
      const { data: result } = await axios.post<{ code: number; message?: string }>(
        "/captcha/sent", new URLSearchParams({ phone, ctcode }), { signal, netease: { noCookie: true } },
      )
      if (signal.aborted) return
      if (result.code !== 200) throw new Error(result.message || "验证码发送失败")
      setRemaining(60)
      setMessage("验证码已发送")
    } catch (error) {
      if (!signal.aborted) setMessage(errorMessage(error))
    } finally {
      if (!signal.aborted) setSending(false)
    }
  }

  return (
    <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault()
      if (sending || form.state.isSubmitting) return
      setMessage("")
      void form.handleSubmit()
    }}>
      <FieldGroup className="gap-3">
        <form.Field name="phone" validators={{ onSubmit: phoneNumberSchema }}>
          {(field) => <Field data-invalid={!field.state.meta.isValid}>
            <FieldLabel htmlFor="library-phone">手机号</FieldLabel>
            <div className="flex gap-2">
              <form.Field name="ctcode">
                {(countryField) => <Combobox items={countryOptions}
                  value={countryOptions.find((item) => item.value === countryField.state.value) ?? null}
                  itemToStringValue={(item) => item.label}
                  isItemEqualToValue={(left, right) => left.value === right.value}
                  onValueChange={(item) => { if (item) countryField.handleChange(item.value) }}>
                  <ComboboxInput aria-label="国家或地区区号" className="max-w-44" onBlur={countryField.handleBlur} />
                  <ComboboxContent>
                    <ComboboxEmpty>未找到国家或地区</ComboboxEmpty>
                    <ComboboxList>{(item) => <ComboboxItem key={item.value} value={item}>{item.label}</ComboboxItem>}</ComboboxList>
                  </ComboboxContent>
                </Combobox>}
              </form.Field>
              <Input id="library-phone" name={field.name} type="tel" autoComplete="tel-national" value={field.state.value}
                onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.target.value.trim())}
                aria-invalid={!field.state.meta.isValid} aria-describedby={!field.state.meta.isValid ? "library-phone-error" : undefined} required />
            </div>
            <FieldError id="library-phone-error" errors={field.state.meta.errors} />
          </Field>}
        </form.Field>
        <form.Field name="captcha" validators={{ onSubmit: captchaSchema }}>
          {(field) => <Field data-invalid={!field.state.meta.isValid}>
            <FieldLabel htmlFor="library-captcha">验证码</FieldLabel>
            <InputGroup>
              <InputGroupInput id="library-captcha" name={field.name} inputMode="numeric" autoComplete="one-time-code" value={field.state.value}
                onBlur={field.handleBlur} onChange={(event) => field.handleChange(event.target.value.trim())}
                aria-invalid={!field.state.meta.isValid} aria-describedby={!field.state.meta.isValid ? "library-captcha-error" : undefined} required />
              <InputGroupAddon align="inline-end">
                <form.Subscribe selector={(state) => state.isSubmitting}>
                  {(submitting) => <InputGroupButton disabled={sending || submitting || remaining > 0} onClick={() => void sendCaptcha()}>
                    {sending && <Spinner data-icon="inline-start" />}
                    {remaining ? `${remaining} 秒后重发` : "获取验证码"}
                  </InputGroupButton>}
                </form.Subscribe>
              </InputGroupAddon>
            </InputGroup>
            <FieldError id="library-captcha-error" errors={field.state.meta.errors} />
          </Field>}
        </form.Field>
        {message && (message === "验证码已发送"
          ? <FieldDescription role="status">{message}</FieldDescription>
          : <Alert variant="destructive"><CircleAlert /><AlertDescription>{message}</AlertDescription></Alert>)}
      </FieldGroup>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => <Button disabled={sending || submitting} type="submit">{submitting && <Spinner data-icon="inline-start" />}登录</Button>}
      </form.Subscribe>
    </form>
  )
}

const manualUidSchema = z.object({ login: z.string().trim().pipe(uidSchema) })
const manualCookieSchema = z.object({ login: cookieLoginSchema })

function ManualLogin({ mode, onLogin }: { mode: "uid" | "cookie"; onLogin: SaveLogin }) {
  const [error, setError] = useState("")
  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [])

  const schema: z.ZodType<{ login: string }, { login: string }> = mode === "uid" ? manualUidSchema : manualCookieSchema
  const form = useForm({
    defaultValues: { login: "" },
    validators: { onSubmit: schema },
    onSubmit: async ({ value: { login } }) => {
      const controller = new AbortController()
      abortRef.current = controller
      const { signal } = controller
      try {
        const next: LibrarySession = mode === "uid"
          ? { mode, profile: await verifyUidLogin(login.trim(), signal) }
          : { mode, ...await verifyCookieLogin(login, signal), refreshedAt: Date.now() }
        if (!signal.aborted) await onLogin(next)
      } catch (reason) {
        if (!signal.aborted) setError(errorMessage(reason))
      }
    },
  })

  return (
    <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault()
      if (form.state.isSubmitting) return
      setError("")
      void form.handleSubmit()
    }}>
      <FieldGroup>
        <form.Field name="login">
          {(field) => {
            const fieldProps = {
              id: "library-manual",
              name: field.name,
              "aria-invalid": !field.state.meta.isValid,
              "aria-describedby": "library-manual-description library-manual-error",
              value: field.state.value,
              onBlur: field.handleBlur,
              onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => field.handleChange(event.target.value),
              required: true,
            }
            return <Field data-invalid={fieldProps["aria-invalid"]}>
              <FieldLabel htmlFor="library-manual">{mode === "uid" ? "网易云音乐 UID" : "网易云音乐 Cookie"}</FieldLabel>
              {mode === "uid"
                ? <Input {...fieldProps} inputMode="numeric" />
                : <Textarea {...fieldProps} autoComplete="off" spellCheck={false} />}
              <FieldDescription id="library-manual-description">{mode === "uid" ? "使用用户 ID 浏览公开歌单。" : "粘贴包含 MUSIC_U 的 Cookie。"}</FieldDescription>
              <FieldError id="library-manual-error" errors={field.state.meta.errors} />
            </Field>
          }}
        </form.Field>
      </FieldGroup>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(submitting) => <Button disabled={submitting} type="submit">{submitting && <Spinner data-icon="inline-start" />}登录</Button>}
      </form.Subscribe>
    </form>
  )
}

export function LoginDialog({ adding, onClose, onLogin }: { adding: boolean; onClose: () => void; onLogin: SaveLogin }) {
  const [mode, setMode] = useState<LoginMode>("qr")
  return (
    <AccountLoginDialog title={adding ? "添加账号" : "登录网易云音乐"} onClose={onClose}>
        <Tabs value={mode} onValueChange={(value) => setMode(value as LoginMode)}>
          <TabsList aria-label="登录方式" className="w-full" variant="line">
            <TabsTrigger value="qr">扫码</TabsTrigger>
            <TabsTrigger value="phone">手机号</TabsTrigger>
            {!adding && <TabsTrigger value="uid">UID</TabsTrigger>}
            <TabsTrigger value="cookie">Cookie</TabsTrigger>
          </TabsList>
          <TabsContent value="qr" keepMounted className="mt-3">{mode === "qr" && <QRLogin onLogin={onLogin} />}</TabsContent>
          <TabsContent value="phone" keepMounted className="mt-3">{mode === "phone" && <PhoneLogin onLogin={onLogin} />}</TabsContent>
          {!adding && <TabsContent value="uid" keepMounted className="mt-3">{mode === "uid" && <ManualLogin mode="uid" onLogin={onLogin} />}</TabsContent>}
          <TabsContent value="cookie" keepMounted className="mt-3">{mode === "cookie" && <ManualLogin mode="cookie" onLogin={onLogin} />}</TabsContent>
        </Tabs>
    </AccountLoginDialog>
  )
}
