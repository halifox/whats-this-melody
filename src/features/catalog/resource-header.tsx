"use client"

import Link from "next/link"
import { MessageCircleIcon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import type { ReactNode } from "react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { ArtistAvatar, Cover } from "./catalog-content"

export function ResourceHeader({
  name, cover, description, details, actions, artist,
}: {
  name: string
  cover?: string
  description?: string
  details?: ReactNode
  actions?: ReactNode
  artist?: boolean
}) {
  return (
    <header className="min-w-0">
      <Card>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
          <CardContent>
            {artist
              ? <ArtistAvatar url={cover} className="size-28 sm:size-40" />
              : <Cover url={cover} className="size-28 rounded-lg sm:size-40" />}
          </CardContent>
          <div className="flex min-w-0 flex-col gap-3 sm:gap-4">
            <CardHeader className="min-w-0">
              <CardTitle><h1 className="[overflow-wrap:anywhere] text-3xl font-semibold tracking-tight sm:text-4xl">{name}</h1></CardTitle>
              {details && <CardDescription className="flex min-w-0 flex-wrap items-center gap-2 [overflow-wrap:anywhere] *:min-w-0 *:max-w-full *:whitespace-normal">{details}</CardDescription>}
            </CardHeader>
            {description && (
              <CardContent>
                <div role="region" aria-label={`${name}简介`} tabIndex={0} className="max-h-28 overflow-y-auto">
                  <p className="whitespace-pre-line [overflow-wrap:anywhere] pr-3 text-sm text-muted-foreground">{description}</p>
                </div>
              </CardContent>
            )}
          </div>
        </div>
        {actions && <CardFooter className="flex-wrap gap-2">{actions}</CardFooter>}
      </Card>
    </header>
  )
}


export function ResourceCommentLink({ id, type }: { id: string; type: number }) {
  return (
    <Link href={`/comment?${new URLSearchParams({ id, type: String(type) })}`} className={buttonVariants({ variant: "outline" })}>
      <MessageCircleIcon data-icon="inline-start" />评论
    </Link>
  )
}
