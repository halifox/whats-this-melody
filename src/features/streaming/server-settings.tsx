import { useId, useState } from "react"
import type { FormEvent } from "react"
import { useMutation } from "@tanstack/react-query"
import { Cloud, CloudOff, Pencil, Plus, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import type { ServerConfig, ServerType } from "./providers"
import {
  connectServer, disconnectServer, removeServer, saveServer,
  serverLabels, setStreamingEnabled, useStreamingServers,
} from "./servers"
import type { ServerDraft } from "./servers"

export function ServerError({ error }: { error: Error | null }) {
  return error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : null
}

export function ServerEditor({ server, select, close }: {
  server?: ServerConfig
  select: boolean
  close: () => void
}) {
  const prefix = useId()
  const [type, setType] = useState<ServerType>(server?.type ?? "navidrome")
  const save = useMutation({
    mutationFn: (draft: ServerDraft) => saveServer(draft, server, select),
    onSuccess: close,
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    save.mutate({
      type,
      name: String(fields.get("name") ?? ""),
      url: String(fields.get("url") ?? ""),
      username: String(fields.get("username") ?? ""),
      password: String(fields.get("password") ?? ""),
    })
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) close() }}>
      <DialogContent showCloseButton={!save.isPending} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{server ? "编辑服务器" : "添加流媒体服务器"}</DialogTitle>
          <DialogDescription>使用你的服务器地址和账号连接音乐库。</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={prefix + "type"}>服务类型</FieldLabel>
              <Select value={type} onValueChange={(value) => { if (value) setType(value) }}>
                <SelectTrigger id={prefix + "type"} className="w-full">
                  <SelectValue>{serverLabels[type]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(serverLabels).map(([value, name]) => <SelectItem key={value} value={value}>{name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor={prefix + "name"}>服务器名称</FieldLabel>
              <Input id={prefix + "name"} name="name" required defaultValue={server?.name} placeholder="我的音乐库" />
            </Field>
            <Field>
              <FieldLabel htmlFor={prefix + "url"}>服务器地址</FieldLabel>
              <Input id={prefix + "url"} name="url" type="url" required defaultValue={server?.url} placeholder="https://music.example.com" />
            </Field>
            <Field>
              <FieldLabel htmlFor={prefix + "username"}>用户名</FieldLabel>
              <Input id={prefix + "username"} name="username" required defaultValue={server?.username} autoComplete="username" />
            </Field>
            <Field>
              <FieldLabel htmlFor={prefix + "password"}>密码</FieldLabel>
              <Input id={prefix + "password"} name="password" type="password" defaultValue={server?.password} autoComplete="current-password" />
            </Field>
          </FieldGroup>
          <ServerError error={save.error} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={save.isPending} onClick={close}>取消</Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "正在验证…" : select ? "保存并连接" : "保存"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function StreamingServerSettings() {
  const { servers, activeServerId, enabled } = useStreamingServers()
  const switchId = useId()
  const [editor, setEditor] = useState<ServerConfig | "new">()
  const [removing, setRemoving] = useState<ServerConfig>()
  const connection = useMutation({ mutationFn: async (server: ServerConfig | null) => {
    if (server) await connectServer(server)
    else disconnectServer()
  } })

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">流媒体服务</h2>
          <FieldLabel htmlFor={switchId} className="mt-1 text-muted-foreground">在侧栏显示流媒体</FieldLabel>
        </div>
        <Switch id={switchId} checked={enabled} onCheckedChange={setStreamingEnabled} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">服务器管理</h3>
        <Button type="button" variant="outline" onClick={() => setEditor("new")}><Plus /> 添加服务器</Button>
      </div>
      <ServerError error={connection.error} />
      {servers.length ? (
        <ul className="divide-y rounded-lg border">
          {servers.map((server) => {
            const active = activeServerId === server.id
            return (
              <li key={server.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{server.name}</span>
                    <Badge variant={active ? "default" : "secondary"}>{active ? "已连接" : serverLabels[server.type]}</Badge>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{server.url}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button type="button" variant="ghost" size="sm" disabled={connection.isPending} onClick={() => connection.mutate(active ? null : server)}>
                    {active ? <CloudOff /> : <Cloud />}{active ? "断开" : "连接"}
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`编辑 ${server.name}`} onClick={() => setEditor(server)}><Pencil /></Button>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`移除 ${server.name}`} onClick={() => setRemoving(server)}><Trash2 /></Button>
                </div>
              </li>
            )
          })}
        </ul>
      ) : <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">尚未添加服务器。</p>}
      {editor && <ServerEditor server={editor === "new" ? undefined : editor} select={false} close={() => setEditor(undefined)} />}
      <AlertDialog open={Boolean(removing)} onOpenChange={(open) => { if (!open) setRemoving(undefined) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>移除服务器？</AlertDialogTitle>
            <AlertDialogDescription>从此浏览器移除「{removing?.name}」及其登录配置。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => {
              if (!removing) return
              removeServer(removing.id)
              setRemoving(undefined)
            }}>移除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
