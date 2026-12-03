"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"

import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"

const songActionLabels = {
  play: "播放", playNext: "下一首播放", enqueue: "加入播放队列",
  like: "喜欢歌曲", addToPlaylist: "添加到歌单", remove: "从当前列表移除", dislike: "不感兴趣",
  artist: "查看歌手", album: "查看专辑", mv: "观看 MV", wiki: "音乐百科",
  comment: "查看评论", search: "搜索同名歌曲",
  copyTitle: "复制歌曲名称", copyId: "复制歌曲 ID", copyInfo: "复制歌曲信息",
  copyLink: "复制分享链接", download: "下载歌曲", cloudImport: "导入至云盘", cloudMatch: "纠正云盘歌曲",
} as const

const songTagLabels = {
  privilege: "VIP、EP 和云盘标签", original: "原唱和翻唱标签", explicit: "显式内容标签",
} as const

type ActionKey = keyof typeof songActionLabels
type TagKey = keyof typeof songTagLabels
type Visibility = { actions: Partial<Record<ActionKey, boolean>>; tags: Partial<Record<TagKey, boolean>> }

export const useSongActionPreferences = create<Visibility>()(persist(() => ({ actions: {}, tags: {} }), {
  name: "music.song-actions",
}))

export function SongActionPreferences() {
  const actions = useSongActionPreferences((state) => state.actions)
  return <FieldGroup>
    {(Object.keys(songActionLabels) as ActionKey[]).map((key) => (
      <Field key={key} orientation="horizontal">
        <FieldLabel htmlFor={`song-action-${key}`}>{songActionLabels[key]}</FieldLabel>
        <Switch id={`song-action-${key}`} checked={actions[key] !== false}
          onCheckedChange={(visible) => useSongActionPreferences.setState((state) => ({ actions: { ...state.actions, [key]: visible } }))} />
      </Field>
    ))}
  </FieldGroup>
}

export function SongTagPreferences() {
  const tags = useSongActionPreferences((state) => state.tags)
  return <FieldGroup>
    {(Object.keys(songTagLabels) as TagKey[]).map((key) => (
      <Field key={key} orientation="horizontal">
        <FieldLabel htmlFor={`song-tag-${key}`}>{songTagLabels[key]}</FieldLabel>
        <Switch id={`song-tag-${key}`} checked={tags[key] !== false}
          onCheckedChange={(visible) => useSongActionPreferences.setState((state) => ({ tags: { ...state.tags, [key]: visible } }))} />
      </Field>
    ))}
  </FieldGroup>
}
