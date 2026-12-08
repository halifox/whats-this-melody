"use client"

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Album, Heart, ListMusic, LogOut, RefreshCw, Settings2 } from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { LoadingStatus } from "@/components/ui/loading-status"
import { SidebarMenuButton } from "@/components/ui/sidebar"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { toast } from "@/components/ui/toast"
import { AccountLoginButton, AccountTriggerIdentity } from "@/features/library/account-control"
import { LoginRequired } from "@/features/library/library-access"
import { AccountLoginDialog, QrLoginCard } from "@/features/library/login-dialog"
import { PageHeader } from "@/features/shell/page-header"
import { useIsMobile } from "@/hooks/use-mobile"
import { QqError, field, getQqQuality, qqQualities, qqRequest, record, setQqQuality, subscribeQqQuality } from "./qq-api"

const accountKey = ["qq", "account"] as const
const channelLabels: Record<string, string> = { qq: "手机 QQ", wechat: "微信", qqmusic: "QQ 音乐 App" }

export function useQqAccount(enabled = true) {
  const client = useQueryClient()
  const query = useQuery({
    queryKey: accountKey,
    queryFn: async ({ signal }) => {
      const capabilities = record((await qqRequest("login/channels", {}, signal)).data)
      if (capabilities.configured !== true) return { capabilities, profile: {} }
      const status = await qqRequest("login/status", {}, signal).catch((error: unknown) => {
        if (error instanceof QqError && error.status === 401) return undefined
        throw error
      })
      const profile = record(record(status?.data).profile)
      const previous = client.getQueryData<{ profile?: object }>(accountKey)?.profile
      if (previous && Object.keys(previous).length && (!Object.keys(profile).length || profileOf(previous).id !== profileOf(profile).id)) {
        client.removeQueries({ queryKey: ["qq", "private"] })
      }
      return { capabilities, profile }
    }, retry: false, enabled,
  })
  const signedIn = Boolean(Object.keys(query.data?.profile ?? {}).length)
  const accountId = signedIn ? profileOf(query.data?.profile).id : undefined
  return { ...query, accountId, signedIn }
}

const LoginContext = createContext(() => {})
export function useQqLogin() {
  return useContext(LoginContext)
}

function QqQr({ channel, onSuccess }: { channel: string; onSuccess: () => void }) {
  const client = useQueryClient()
  const [attempt, setAttempt] = useState(0)
  const refresh = () => setAttempt((value) => value + 1)
  const qr = useQuery({
    queryKey: ["qq", "qr", channel, attempt], gcTime: 0, staleTime: Infinity,
    retry: (failures, error) => failures === 0 && error instanceof QqError && error.status === 409,
    retryDelay: 1000,
    // Creating a challenge changes upstream state. Let remounts share the
    // in-flight request instead of aborting and immediately creating another.
    queryFn: async () => {
      const key = field(record((await qqRequest("login/qr/key", { channel })).data).unikey)
      if (!key) throw new Error("获取二维码失败")
      const image = field(record((await qqRequest("login/qr/create", { key })).data).qrimg)
      if (!image.startsWith("data:image/")) throw new Error("获取二维码失败")
      return { key, image }
    },
  })
  const key = qr.data?.key
  const check = useQuery({
    queryKey: ["qq", "qr-status", key], gcTime: 0, enabled: Boolean(key), retry: false,
    queryFn: ({ signal }) => qqRequest("login/qr/check", { key }, signal),
    refetchInterval: (query) => query.state.error || [800, 803].includes(Number(query.state.data?.code)) ? false : 1500,
    refetchOnWindowFocus: false,
  })
  const status = Number(check.data?.code ?? 801)
  const [verificationError, setVerificationError] = useState("")
  useEffect(() => {
    if (status === 800 && key) {
      const timer = window.setTimeout(refresh, 650)
      return () => window.clearTimeout(timer)
    }
    if (status !== 803) return
    let active = true
    void client.invalidateQueries({ queryKey: accountKey }).then(() => {
      if (!active) return
      const value = client.getQueryData<{ profile?: object }>(accountKey)
      if (Object.keys(value?.profile ?? {}).length) onSuccess()
      else setVerificationError("未能确认登录状态，请重试")
    })
    return () => { active = false }
  }, [client, key, onSuccess, status])
  useEffect(() => () => {
    if (!key) return
    const state = client.getQueryData<{ code?: number }>(["qq", "qr-status", key])
    if (state?.code !== 803) void qqRequest("login/qr/cancel", { key }, undefined, {}).catch(() => {})
  }, [client, key])
  const error = qr.error instanceof QqError && qr.error.status === 409
    ? "另一个二维码正在生成或确认，请稍后重试"
    : qr.error?.message ?? check.error?.message ?? (verificationError || undefined)
  return <QrLoginCard pending={!qr.data} error={error} retry={() => { setVerificationError(""); refresh() }}
    status={!qr.data ? "正在获取二维码…" : status === 800 ? "二维码已过期，正在刷新" :
      status === 802 ? "扫码成功，请在手机上确认" : status === 803 ? "正在验证登录" : `请用${channelLabels[channel]}扫码`}
    nickname={status === 802 ? field(check.data?.nickname) : undefined}
    avatarUrl={status === 802 ? field(check.data?.avatarUrl) : undefined}>
    {qr.data && <Image unoptimized width={176} height={176} src={qr.data.image} alt="QQ 音乐登录二维码" className="size-full rounded-md bg-white p-2" />}
  </QrLoginCard>
}

export function QqLoginProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return <LoginContext.Provider value={() => setOpen(true)}>
    {children}
    {open && <QqLogin onClose={() => setOpen(false)} />}
  </LoginContext.Provider>
}

function QqLogin({ onClose }: { onClose: () => void }) {
  const account = useQqAccount()
  const [selected, select] = useState("")
  const settings = account.data?.capabilities
  const channels = Array.isArray(settings?.channels) ? settings.channels.filter((channel): channel is string =>
    typeof channel === "string" && Object.hasOwn(channelLabels, channel)) : []
  const current = selected || (channels.includes("qqmusic") ? "qqmusic" : channels[0])
  return <AccountLoginDialog title="登录 QQ 音乐" onClose={onClose}>
    {current && settings?.configured === true ? <div className="flex flex-col gap-3">
      <Tabs value={current} onValueChange={(value) => select(String(value))}>
        <TabsList aria-label="登录方式" variant="line" className="w-full">
          {channels.map((channel) => <TabsTrigger key={channel} value={channel}>{channelLabels[channel]}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <QqQr key={current} channel={current} onSuccess={onClose} />
    </div> : <QrLoginCard pending={account.isPending} status="正在检查登录方式…" retry={() => void account.refetch()}
      error={account.error?.message ?? (!account.isPending ? "当前部署尚未启用 QQ 音乐扫码登录" : undefined)} />}
  </AccountLoginDialog>
}

function useRefreshQqAccount() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => qqRequest("login/refresh", {}, undefined, {}),
    onSuccess: (result) => {
      const data = record(result.data)
      if (data.rotated === true) {
        toast.add({ title: "QQ 音乐登录凭证已更新", type: "success" })
      } else if (data.reason === "no-refresh-credential") {
        toast.add({ title: "此登录方式未提供续期凭证，原会话未更改" })
      } else if (data.reason === "refresh-failed") {
        toast.add({ title: "QQ 音乐续期失败，原会话未更改", type: "error" })
      } else {
        toast.add({ title: "QQ 音乐未返回更新的会话" })
      }
    },
    onError: (error) => toast.add({ title: error.message, type: "error" }),
    onSettled: () => client.invalidateQueries({ queryKey: accountKey }),
  })
}

function profileOf(value: unknown) {
  const profile = record(value)
  return { id: field(profile.musicid, profile.str_musicid), avatar: field(profile.avatarUrl, profile.logo),
    name: field(profile.nickname, profile.nick, record(profile.info).nick) || "QQ 音乐" }
}

export function QqAccountControl({ sidebar, onNavigate }: { sidebar?: boolean; onNavigate?: () => void }) {
  const account = useQqAccount()
  const client = useQueryClient()
  const openLogin = useQqLogin()
  const refresh = useRefreshQqAccount()
  const isMobile = useIsMobile()
  const [confirm, setConfirm] = useState(false)
  const logout = useMutation({
    mutationFn: () => qqRequest("logout", {}, undefined, {}),
    onSettled: async () => {
      await client.cancelQueries({ queryKey: ["qq"] })
      client.removeQueries({ queryKey: ["qq"], predicate: (query) => query.queryKey[1] !== "account" })
      await client.invalidateQueries({ queryKey: accountKey })
      setConfirm(false)
      onNavigate?.()
    },
  })
  if (!account.signedIn) return <AccountLoginButton sidebar={sidebar} isRestoring={account.isPending}
    onClick={() => { onNavigate?.(); openLogin() }} />
  const profile = profileOf(account.data?.profile)
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger render={sidebar
        ? <SidebarMenuButton size="lg" className="group-data-[collapsible=icon]:justify-center" aria-label="账号菜单" tooltip={profile.name} />
        : <Button variant="outline" className="max-w-48" aria-label="账号菜单" />}>
        <AccountTriggerIdentity sidebar={sidebar} profile={profile} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side={sidebar ? (isMobile ? "top" : "right") : "bottom"} align="end" className="w-60">
        <DropdownMenuGroup><DropdownMenuLabel className="flex flex-col gap-1"><span className="truncate">{profile.name}</span>
          <span className="text-muted-foreground">UID {profile.id}</span></DropdownMenuLabel></DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={onNavigate} render={<Link href="/qq/library" />}><ListMusic />我的歌单</DropdownMenuItem>
          <DropdownMenuItem onClick={onNavigate} render={<Link href="/qq/liked" />}><Heart />我喜欢的音乐</DropdownMenuItem>
          <DropdownMenuItem onClick={onNavigate} render={<Link href="/qq/library?tab=albums" />}><Album />收藏的专辑</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem disabled={refresh.isPending} onClick={() => refresh.mutate()}><RefreshCw />检查登录状态</DropdownMenuItem>
          <DropdownMenuItem onClick={onNavigate} render={<Link href="/qq/account" />}><Settings2 />QQ 音乐设置</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}><LogOut />退出登录</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    {confirm && <AlertDialog open onOpenChange={setConfirm}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>退出登录</AlertDialogTitle>
        <AlertDialogDescription>确认退出当前账号？</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => logout.mutate()}>退出登录</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>}
  </>
}

export function QqAccount() {
  const account = useQqAccount()
  const openLogin = useQqLogin()
  const vip = useQuery({
    queryKey: ["qq", "private", "vip", profileOf(account.data?.profile).id], enabled: account.signedIn, retry: false,
    queryFn: ({ signal }) => qqRequest("user/vip", {}, signal),
  })
  const vipLabel = { green: "绿钻会员", super: "超级会员", free: "普通账号", unknown: "会员状态未知" }[String(vip.data?.vipLevel)]
  const quality = useSyncExternalStore(subscribeQqQuality, getQqQuality, () => "128")
  return <section className="flex min-w-0 flex-col gap-4">
    <PageHeader title="QQ 音乐账号" description={vipLabel} actions={account.signedIn && <QqAccountControl />} />
    {account.isPending ? <LoadingStatus label="正在恢复账号" /> : !account.signedIn && <LoginRequired onLogin={openLogin} />}
    <Card>
      <CardHeader><CardTitle><h2>默认播放音质</h2></CardTitle></CardHeader>
      <CardContent>
        <ToggleGroup aria-label="默认播放音质" variant="outline" className="max-w-full flex-wrap" value={[quality]}
          onValueChange={([value]) => {
            const next = qqQualities.find(({ id }) => id === value)
            if (next) setQqQuality(next.id)
          }}>
          {qqQualities.map(({ id, label }) => <ToggleGroupItem key={id} value={id}>{label}</ToggleGroupItem>)}
        </ToggleGroup>
      </CardContent>
    </Card>
  </section>
}
