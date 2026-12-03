'use client'

import { PageHeader } from "@/features/shell/page-header"
import { type ReactNode } from "react"
import { ListMusic } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { CatalogState } from "@/features/catalog/catalog-content"
import { useLibrary } from "./library-context"

export function LibraryAccess({ title, publicOnly, children }: { title: string; publicOnly?: boolean; children: ReactNode }) {
  const { profile, mode, isRestoring, openLogin } = useLibrary()

  return <section className="flex flex-col gap-6">
    <PageHeader title={title} />
    {isRestoring ? <CatalogState pending>{null}</CatalogState> : profile && (publicOnly || mode !== "uid") ? children : (
      <Card>
        <CardContent>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon"><ListMusic /></EmptyMedia>
              <EmptyTitle>{mode === "uid" ? "使用完整账号登录后即可查看" : "登录后即可查看"}</EmptyTitle>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => openLogin()}>{mode === "uid" ? "使用网易云音乐账号登录" : "登录"}</Button>
            </EmptyContent>
          </Empty>
        </CardContent>
      </Card>
    )}
  </section>
}
