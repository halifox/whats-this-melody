"use client"

import { useMemo, useState, type ReactNode } from "react"
import { ListFilter, UserRound } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import { SkeletonLine } from "@/components/ui/skeleton-line"
import { usePreferences } from "@/features/settings/preferences"
import { secureMediaUrl } from "@/features/netease/tracks"
import { CommentFilterEditor } from "./comment-filter-editor"
import { compileCommentFilter } from "../media-model"

type CommentAuthor = { nickname?: string; avatarUrl?: string }

export interface DisplayComment {
  commentId: string | number
  user?: CommentAuthor
  content?: string
  time?: number
  timeStr?: string
  ipLocation?: { location?: string }
  beReplied?: { beRepliedCommentId: string | number; user?: CommentAuthor; content?: string }[]
}

export function useCommentFilter() {
  const terms = usePreferences((preferences) => preferences.excludedCommentTerms)
  return useMemo(() => compileCommentFilter(terms), [terms])
}

export function CommentPanelView({ total, label, sort, children }: {
  total?: number; label?: string; sort?: ReactNode; children: ReactNode
}) {
  const [editingFilter, setEditingFilter] = useState(false)
  return <Card className="@container/comments" role={label ? "region" : undefined} aria-label={label}>
    <CardHeader className="flex flex-col items-start gap-2 @min-[28rem]/comments:flex-row @min-[28rem]/comments:flex-wrap @min-[28rem]/comments:items-center @min-[28rem]/comments:justify-between">
      <CardTitle><h2 className="flex min-h-5 items-center gap-2">评论 {total !== undefined && <Badge variant="secondary">{total.toLocaleString("zh-CN")}</Badge>}</h2></CardTitle>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {sort}
        <Dialog open={editingFilter} onOpenChange={setEditingFilter}>
          <DialogTrigger render={<Button variant="outline" size="sm" />}>
            <ListFilter data-icon="inline-start" />评论过滤
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>评论过滤</DialogTitle></DialogHeader>
            {editingFilter && <CommentFilterEditor onSaved={() => setEditingFilter(false)} />}
          </DialogContent>
        </Dialog>
      </div>
    </CardHeader>
    <CardContent className="grid min-w-0 grid-cols-1 gap-4">{children}</CardContent>
  </Card>
}

function CommentRow({ avatar, author, details, body, actions, children }: {
  avatar?: ReactNode; author: ReactNode; details: ReactNode; body: ReactNode; actions?: ReactNode; children?: ReactNode
}) {
  return <Item role="listitem" variant="outline" className="items-start">
    {avatar && <ItemMedia>{avatar}</ItemMedia>}
    <ItemContent className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <ItemTitle className="min-w-0 wrap-anywhere">{author}</ItemTitle>
        {details}
      </div>
      {body}
      {children}
      {actions && <ItemActions className="flex-wrap">{actions}</ItemActions>}
    </ItemContent>
  </Item>
}

export function CommentRowsSkeleton({ showAvatars = true, canHug = false }: { showAvatars?: boolean; canHug?: boolean }) {
  return <>
    <span role="status" className="sr-only">正在加载评论</span>
    <ItemGroup aria-hidden="true" className="gap-2">
      {[0, 1, 2].map((index) => <CommentRow key={index}
        avatar={showAvatars && <Skeleton className="size-8 rounded-full" />}
        author={<SkeletonLine className="w-20" />}
        details={<div className="text-xs"><SkeletonLine className="w-16" /></div>}
        body={<div className="text-sm"><SkeletonLine className="w-3/5" /></div>}
        actions={<><Skeleton className="h-7 w-12" />{canHug && <Skeleton className="size-7" />}</>} />)}
    </ItemGroup>
  </>
}

export function CommentList<T extends DisplayComment>({ items, defaultAuthor, showAvatars = true, actions }: {
  items: T[]; defaultAuthor: string; showAvatars?: boolean; actions?: (comment: T) => ReactNode
}) {
  if (!items.length) return null
  return <ItemGroup role="list" className="gap-2">{items.map((comment) => (
    <CommentRow key={comment.commentId} avatar={showAvatars && <Avatar>
      {comment.user?.avatarUrl && <AvatarImage src={secureMediaUrl(comment.user.avatarUrl)} alt="" />}
      <AvatarFallback><UserRound aria-hidden /></AvatarFallback>
    </Avatar>}
      author={comment.user?.nickname || defaultAuthor}
      details={<>
        <span className="text-xs text-muted-foreground">{comment.timeStr || (comment.time && new Date(comment.time).toLocaleDateString("zh-CN"))}</span>
        {comment.ipLocation?.location && <span className="text-xs text-muted-foreground">{comment.ipLocation.location}</span>}
      </>}
      body={<p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm">{comment.content || "评论已删除"}</p>}
      actions={actions?.(comment)}>
      {comment.beReplied?.map((parent) => (
        <blockquote key={parent.beRepliedCommentId} className="ps-3 text-sm [overflow-wrap:anywhere]">
          <ItemDescription className="line-clamp-none"><strong>{parent.user?.nickname}</strong>{" "}{parent.content || "原评论已删除"}</ItemDescription>
        </blockquote>
      ))}
    </CommentRow>
  ))}</ItemGroup>
}
