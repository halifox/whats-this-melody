import { useId, useState } from "react"
import { useForm } from "@tanstack/react-form"
import { z } from "zod"
import { useMutation } from "@tanstack/react-query"
import { AlertCircle, Cloud, CloudOff, Pencil, Plus, Trash2 } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { normalizeServerUrl, type ServerConfig } from "./providers"
import {
  connectServer, disconnectServer, removeServer, saveServer,
  serverLabels, setStreamingEnabled, useStreamingServers,
} from "./servers"
import type { ServerDraft } from "./servers"

export function ServerError({ error }: { error: Error | null }) {
  return error ? <Alert variant="destructive"><AlertCircle /><AlertDescription>{error.message}</AlertDescription></Alert> : null
}

const serverSchema = z.object({
  type: z.enum(["navidrome", "jellyfin", "emby", "subsonic", "opensubsonic"]),
  name: z.string().trim().min(1, "请输入服务器名称和用户名"),
  url: z.string().refine((value) => {
    try {
      normalizeServerUrl(value)
      return true
    } catch {
      return false
    }
  }, "请输入完整的 HTTP 或 HTTPS 服务器地址"),
  username: z.string().trim().min(1, "请输入服务器名称和用户名"),
  password: z.string(),
})

const serverFields = [
  { name: "name", label: "服务器名称", type: "text", placeholder: "我的音乐库" },
  { name: "url", label: "服务器地址", type: "url", placeholder: "https://music.example.com" },
  { name: "username", label: "用户名", type: "text", autoComplete: "username" },
  { name: "password", label: "密码", type: "password", autoComplete: "current-password" },
] as const

export function ServerEditor({ server, select, close }: {
  server?: ServerConfig
  select: boolean
  close: () => void
}) {
  const prefix = useId()
  const save = useMutation({
    mutationFn: (draft: ServerDraft) => saveServer(draft, server, select),
    onSuccess: close,
  })

  const defaultValues: ServerDraft = {
    type: server?.type ?? "navidrome",
    name: server?.name ?? "",
    url: server?.url ?? "",
    username: server?.username ?? "",
    password: server?.password ?? "",
  }
  const form = useForm({
    defaultValues,
    validators: { onSubmit: serverSchema },
    onSubmit: ({ value }) => save.mutate(value),
  })

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) close() }}>
      <DialogContent showCloseButton={!save.isPending} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{server ? "编辑服务器" : "添加流媒体服务器"}</DialogTitle>
          <DialogDescription>使用你的服务器地址和账号连接音乐库。</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={(event) => { event.preventDefault(); void form.handleSubmit() }} className="grid gap-4">
          <FieldGroup>
            <form.Field name="type">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor={prefix + "type"}>服务类型</FieldLabel>
                  <Select name={field.name} value={field.state.value} onValueChange={(value) => { if (value) field.handleChange(value) }}>
                    <SelectTrigger id={prefix + "type"} className="w-full" onBlur={field.handleBlur}>
                      <SelectValue>{serverLabels[field.state.value]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {Object.entries(serverLabels).map(([value, name]) => <SelectItem key={value} value={value}>{name}</SelectItem>)}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </form.Field>
            {serverFields.map(({ name, label, ...inputProps }) => (
              <form.Field key={name} name={name}>
                {(field) => {
                  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
                  const id = prefix + name
                  return (
                    <Field data-invalid={invalid}>
                      <FieldLabel htmlFor={id}>{label}</FieldLabel>
                      <Input
                        {...inputProps}
                        id={id}
                        name={field.name}
                        required={name !== "password"}
                        value={field.state.value}
                        onChange={(event) => field.handleChange(event.currentTarget.value)}
                        onBlur={field.handleBlur}
                        aria-invalid={invalid}
                        aria-describedby={invalid ? id + "-error" : undefined}
                      />
                      {invalid && <FieldError id={id + "-error"} errors={field.state.meta.errors} />}
                    </Field>
                  )
                }}
              </form.Field>
            ))}
          </FieldGroup>
          <ServerError error={save.error} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={close}>取消</Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Spinner data-icon="inline-start" />}
              {save.isPending ? "正在验证…" : select ? "保存并连接" : "保存"}
            </Button>
          </DialogFooter>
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
    <Card>
      <CardHeader>
        <CardTitle><h2>流媒体服务</h2></CardTitle>
        <CardAction><Button type="button" variant="outline" onClick={() => setEditor("new")}><Plus data-icon="inline-start" />添加服务器</Button></CardAction>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-4">
        <FieldGroup>
          <Field orientation="horizontal">
            <FieldLabel htmlFor={switchId}>在侧栏显示流媒体</FieldLabel>
            <Switch id={switchId} checked={enabled} onCheckedChange={setStreamingEnabled} />
          </Field>
        </FieldGroup>
        <Separator />
        <h3 className="text-sm font-medium">服务器管理</h3>
        <ServerError error={connection.error} />
        {servers.length ? (
          <ItemGroup role="list" className="gap-2">
            {servers.map((server) => {
              const active = activeServerId === server.id
              return (
                <Item key={server.id} role="listitem" variant="outline" size="sm" className="flex-wrap">
                  <ItemContent className="min-w-0">
                    <ItemTitle className="min-w-0">
                      <span className="truncate">{server.name}</span>
                      <Badge variant={active ? "default" : "secondary"}>{active ? "已连接" : serverLabels[server.type]}</Badge>
                    </ItemTitle>
                    <ItemDescription className="block truncate">{server.url}</ItemDescription>
                  </ItemContent>
                  <ItemActions className="flex-wrap">
                    <Button type="button" variant="ghost" size="sm" disabled={connection.isPending} onClick={() => connection.mutate(active ? null : server)}>
                      {active ? <CloudOff data-icon="inline-start" /> : <Cloud data-icon="inline-start" />}{active ? "断开" : "连接"}
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`编辑 ${server.name}`} onClick={() => setEditor(server)}><Pencil /></Button>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`移除 ${server.name}`} onClick={() => setRemoving(server)}><Trash2 /></Button>
                  </ItemActions>
                </Item>
              )
            })}
          </ItemGroup>
        ) : <Empty><EmptyHeader><EmptyTitle>尚未添加服务器。</EmptyTitle></EmptyHeader></Empty>}
      </CardContent>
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
    </Card>
  )
}
