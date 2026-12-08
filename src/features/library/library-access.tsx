'use client'

import { PageHeader } from "@/features/shell/page-header"
import { type ReactNode } from "react"
import { ListMusic } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { LoadingStatus } from "@/components/ui/loading-status"
import { useLibrary } from "./library-context"

export function LibraryAccess({ title, description, publicOnly, children }: {
  title: string; description?: ReactNode; publicOnly?: boolean; children: ReactNode
}) {
  const { profile, mode, isRestoring, openLogin } = useLibrary()
  return <LibraryAccessView title={title} description={description} pending={isRestoring}
    signedIn={Boolean(profile && (publicOnly || mode !== "uid"))} openLogin={openLogin} uidOnly={mode === "uid"}>
    {children}
  </LibraryAccessView>
}

export function LibraryAccessView({ title, description, pending, signedIn, openLogin, uidOnly, children }: {
  title: string; description?: ReactNode; pending: boolean; signedIn: boolean; openLogin: () => void
  uidOnly?: boolean; children: ReactNode
}) {
  return <section className="flex min-w-0 flex-col gap-4">
    <PageHeader title={title} description={!pending && signedIn ? description : undefined} />
    {pending ? <LoadingStatus label="正在恢复账号" /> : signedIn ? children : (
      <LoginRequired onLogin={openLogin} uidOnly={uidOnly} />
    )}
  </section>
}

export function LoginRequired({ onLogin, uidOnly, message }: {
  onLogin: () => void; uidOnly?: boolean; message?: string
}) {
  return <Card data-login-required="">
    <CardContent>
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon"><ListMusic aria-hidden="true" /></EmptyMedia>
          <EmptyTitle>{message ?? (uidOnly ? "使用完整账号登录后即可查看" : "登录后即可查看")}</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={() => onLogin()}>{uidOnly ? "使用网易云音乐账号登录" : "登录"}</Button>
        </EmptyContent>
      </Empty>
    </CardContent>
  </Card>
}
