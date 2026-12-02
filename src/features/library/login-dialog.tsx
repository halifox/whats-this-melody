import { useEffect, useRef, useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { QRCodeSVG } from "qrcode.react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { verifyCookieLogin, verifyUidLogin, type LibrarySession, type LoginMode } from "./library-session"

type SaveLogin = (session: LibrarySession) => Promise<void>

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "登录失败，请重试"
}

const qrTips: Record<number, string> = {
  800: "二维码已过期，正在刷新", 801: "请用网易云音乐 App 扫码",
  802: "扫码成功，请在手机上确认", 803: "正在验证登录",
}

interface QRState { key?: string; status: number; nickname?: string; error?: string }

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
      const { data: response } = await axios.post<{ code: number; cookie?: string; nickname?: string }>(
        "/login/qr/check", new URLSearchParams({ key }), { signal, netease: { noCookie: true } },
      )
      if (signal.aborted) return
      setQR({ key, status: response.code, nickname: response.nickname })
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
          throw new Error("二维码状态异常，请刷新二维码")
      }
    }

    void load().catch(showError)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [attempt])

  return (
    <div className="flex flex-col items-center gap-3 py-3">
      {qr.key && <div className="rounded-md bg-white p-3"><QRCodeSVG value={`https://music.163.com/login?codekey=${qr.key}`} size={160} title="网易云音乐登录二维码" /></div>}
      <p role={qr.error ? "alert" : "status"}>{qr.error ?? (qr.key ? qrTips[qr.status] : "正在获取二维码…")}</p>
      {qr.status === 802 && qr.nickname && <p>{qr.nickname}</p>}
      <Button variant="outline" onClick={() => { setQR({ status: 801 }); setAttempt(attempt + 1) }}>刷新二维码</Button>
    </div>
  )
}

interface CountryGroup {
  label: string
  countryList: { zh: string; code: string | number }[]
}

function PhoneLogin({ onLogin }: { onLogin: SaveLogin }) {
  const [phone, setPhone] = useState("")
  const [ctcode, setCode] = useState("86")
  const [captcha, setCaptcha] = useState("")
  const [remaining, setRemaining] = useState(0)
  const [pending, setPending] = useState<"send" | "login" | null>(null)
  const [message, setMessage] = useState("")
  const abortRef = useRef<AbortController | null>(null)
  const { data: countries } = useQuery({
    queryKey: ["library-countries"],
    queryFn: ({ signal }) => axios.get<{ data?: CountryGroup[] }>("/countries/code/list", {
      params: { timestamp: Date.now() }, signal, netease: { noCookie: true },
    }).then(({ data }) => data),
    staleTime: Infinity,
  })
  useEffect(() => () => abortRef.current?.abort(), [])
  useEffect(() => {
    if (remaining <= 0) return
    const timeout = window.setTimeout(() => setRemaining((value) => value - 1), 1000)
    return () => window.clearTimeout(timeout)
  }, [remaining])

  async function request(action: "send" | "login") {
    if (pending) return
    if (!/^\d{5,15}$/.test(phone) || (action === "login" && !/^\d{4,8}$/.test(captcha))) {
      setMessage("请输入有效的手机号和验证码")
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    const { signal } = controller
    setPending(action)
    setMessage("")
    try {
      if (action === "send") {
        const { data: result } = await axios.post<{ code: number; message?: string }>(
          "/captcha/sent", new URLSearchParams({ phone, ctcode }), { signal, netease: { noCookie: true } },
        )
        if (result.code !== 200) throw new Error(result.message || "验证码发送失败")
        setRemaining(60)
        setMessage("验证码已发送")
        return
      }
      const params = { phone, ctcode, captcha }
      const { data: verified } = await axios.post<{ code: number; data?: boolean; message?: string }>(
        "/captcha/verify", new URLSearchParams(params), { signal, netease: { noCookie: true } },
      )
      if (verified.code !== 200 || !verified.data) throw new Error(verified.message || "验证码错误")
      const { data: result } = await axios.post<{ code: number; cookie?: string; message?: string }>(
        "/login/cellphone", new URLSearchParams(params), { signal, netease: { noCookie: true } },
      )
      if (result.code !== 200 || !result.cookie) throw new Error(result.message || "手机号登录失败")
      const account = await verifyCookieLogin(result.cookie, signal)
      if (!signal.aborted) await onLogin({ ...account, mode: "phone", refreshedAt: Date.now() })
    } catch (error) {
      if (!signal.aborted) setMessage(errorMessage(error))
    } finally {
      if (!signal.aborted) setPending(null)
    }
  }

  return (
    <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void request("login") }}>
      <FieldGroup className="gap-3">
        <Field>
          <FieldLabel htmlFor="library-phone">手机号</FieldLabel>
          <div className="flex gap-2">
            <Select value={ctcode} onValueChange={(value) => { if (value) setCode(value) }}>
              <SelectTrigger aria-label="国家或地区区号" className="max-w-40">
                <SelectValue>+{ctcode}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {!(countries?.data?.length) && <SelectItem value="86">中国 (+86)</SelectItem>}
                {countries?.data?.map((group) => <SelectGroup key={group.label}>
                  <SelectLabel>{group.label}</SelectLabel>
                  {group.countryList.map((country) => <SelectItem key={country.zh} value={String(country.code)}>{country.zh} (+{country.code})</SelectItem>)}
                </SelectGroup>)}
              </SelectContent>
            </Select>
            <Input id="library-phone" type="tel" autoComplete="tel-national" value={phone} onChange={(event) => setPhone(event.target.value.trim())} required />
          </div>
        </Field>
        <Field>
          <FieldLabel htmlFor="library-captcha">验证码</FieldLabel>
          <div className="flex gap-2">
            <Input id="library-captcha" inputMode="numeric" autoComplete="one-time-code" value={captcha} onChange={(event) => setCaptcha(event.target.value.trim())} required />
            <Button type="button" variant="outline" disabled={!!pending || remaining > 0} onClick={() => void request("send")}>
              {remaining ? `${remaining} 秒后重发` : "获取验证码"}
            </Button>
          </div>
        </Field>
        {message && <FieldDescription role="status">{message}</FieldDescription>}
      </FieldGroup>
      <Button disabled={!!pending} type="submit">登录</Button>
    </form>
  )
}

function ManualLogin({ mode, onLogin }: { mode: "uid" | "cookie"; onLogin: SaveLogin }) {
  const [value, setValue] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const controller = new AbortController()
    abortRef.current = controller
    const { signal } = controller
    setPending(true)
    setError("")
    try {
      const next: LibrarySession = mode === "uid"
        ? { mode, profile: await verifyUidLogin(value.trim(), signal) }
        : { mode, ...await verifyCookieLogin(value, signal), refreshedAt: Date.now() }
      if (!signal.aborted) await onLogin(next)
    } catch (reason) {
      if (!signal.aborted) setError(errorMessage(reason))
    } finally {
      if (!signal.aborted) setPending(false)
    }
  }

  return (
    <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
      <FieldGroup>
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor="library-manual">{mode === "uid" ? "网易云音乐 UID" : "网易云音乐 Cookie"}</FieldLabel>
          {mode === "uid"
            ? <Input id="library-manual" aria-invalid={!!error} aria-describedby="library-manual-description" inputMode="numeric" value={value} onChange={(event) => setValue(event.target.value)} required />
            : <Textarea id="library-manual" aria-invalid={!!error} aria-describedby="library-manual-description" autoComplete="off" spellCheck={false} value={value} onChange={(event) => setValue(event.target.value)} required />}
          <FieldDescription id="library-manual-description">{mode === "uid" ? "使用用户 ID 浏览公开歌单。" : "粘贴包含 MUSIC_U 的 Cookie。"}</FieldDescription>
          {error && <FieldError>{error}</FieldError>}
        </Field>
      </FieldGroup>
      <Button disabled={pending} type="submit">登录</Button>
    </form>
  )
}

export function LoginDialog({ adding, onClose, onLogin }: { adding: boolean; onClose: () => void; onLogin: SaveLogin }) {
  const [mode, setMode] = useState<LoginMode>("qr")
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{adding ? "添加账号" : "登录网易云音乐"}</DialogTitle>
          <DialogDescription>选择登录方式</DialogDescription>
        </DialogHeader>
        <Tabs value={mode} onValueChange={(value) => setMode(value as LoginMode)}>
          <TabsList aria-label="登录方式" className="w-full">
            <TabsTrigger value="qr">扫码</TabsTrigger>
            <TabsTrigger value="phone">手机号</TabsTrigger>
            {!adding && <TabsTrigger value="uid">UID</TabsTrigger>}
            <TabsTrigger value="cookie">Cookie</TabsTrigger>
          </TabsList>
          {mode === "qr" && <TabsContent value="qr" className="mt-3"><QRLogin onLogin={onLogin} /></TabsContent>}
          {mode === "phone" && <TabsContent value="phone" className="mt-3"><PhoneLogin onLogin={onLogin} /></TabsContent>}
          {(mode === "uid" || mode === "cookie") && <TabsContent key={mode} value={mode} className="mt-3"><ManualLogin mode={mode} onLogin={onLogin} /></TabsContent>}
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
