'use client'

import { lazy, Suspense } from "react";
import { ChevronUp, CircleAlert, Heart, History, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Item, ItemActions, ItemGroup } from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { usePreferences } from "@/features/settings/preferences";
import { findLyricIndex } from "./lyrics";
import { useLyricPreferences } from "./lyric-preferences";
import { useFilteredLyrics, useTrackLyrics } from "./lyric-query";
import { useLyricClockOffset, useLyricText } from "./lyric-text";
import { useLibrary } from "@/features/library/library-context";
import { usePlayer } from "@/features/player/player-context";
import { Progress, QualitySelector, QueueSheet, Transport, Volume } from "./player-controls";
import { Artwork } from "./track-display";
import { artistNames } from "./track-text";

const NowPlaying = lazy(() => import("./now-playing").then((module) => ({ default: module.NowPlaying })));

function LikeCurrentTrack() {
  const { current } = usePlayer();
  const { likedSongIds, toggleSongLike } = useLibrary();
  if (!current || (current.source && current.source !== "netease")) return null;
  const liked = likedSongIds.has(current.id);
  return <Button size="icon" variant={liked ? "secondary" : "ghost"} aria-pressed={liked} aria-label={liked ? "取消喜欢" : "喜欢"} title={liked ? "取消喜欢" : "喜欢"} onClick={() => { void toggleSongLike(current.id); }}><Heart /></Button>;
}

export function PlayerBar() {
  const { current, mode, position, error, outputLatency } = usePlayer();
  const { barLyricShow } = usePreferences();
  const lyrics = useTrackLyrics(current, barLyricShow);
  const lines = useFilteredLyrics(lyrics);
  const { traditional, punctuation } = useLyricPreferences();
  const transform = useLyricText(traditional, punctuation);
  const offset = useLyricClockOffset(current, outputLatency);
  const currentLyric = lines[findLyricIndex(lines, position * 1000 + offset)]?.text;
  return (
    <footer role="contentinfo" className="relative shrink-0 border-t bg-background px-3 py-2 sm:px-6 sm:py-3" aria-label="播放器">
      <div className="mx-auto grid max-w-screen-2xl grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(220px,480px)_minmax(0,1fr)] sm:gap-x-6">
        <div className="row-start-1 flex min-w-0 items-center gap-2">
          <Dialog>
            <DialogTrigger data-player-open disabled={!current} aria-label="打开正在播放" render={<Button variant="ghost" className="h-auto min-w-0 justify-start gap-2 px-2 py-1 text-left" />}>
              <Artwork track={current} className="size-9 sm:size-10" />
              <span className="grid min-w-0 gap-0.5">
                <span className="truncate">{current?.title ?? "尚未播放"}</span>
                {current && <span className="truncate text-xs text-muted-foreground">{barLyricShow && currentLyric ? transform(currentLyric) : artistNames(current)}</span>}
              </span>
              {current && <ChevronUp data-icon="inline-end" className="hidden shrink-0 sm:block" />}
            </DialogTrigger>
            <DialogContent showCloseButton={false} className="h-dvh w-screen max-w-none! gap-0 overflow-auto rounded-none! p-0">
              <DialogTitle className="sr-only">正在播放</DialogTitle>
              <Suspense fallback={<div role="status" aria-label="正在加载播放器" className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-8"><DialogClose data-player-close aria-label="关闭正在播放" render={<Button variant="ghost" size="icon" className="self-end" />}><X /></DialogClose><Skeleton className="h-8 w-40" /><Skeleton className="h-56 w-full" /></div>}>
                <NowPlaying />
              </Suspense>
            </DialogContent>
          </Dialog>
          <div className="hidden sm:block"><LikeCurrentTrack /></div>
        </div>
        <div className="contents sm:flex sm:flex-col sm:gap-1">
          <Transport className="row-start-1" />
          <Progress className="col-span-3 row-start-2" />
        </div>
        <div className="row-start-1 flex items-center justify-end gap-1">
          <div className="hidden xl:block"><QualitySelector /></div>
          <div className="hidden lg:block"><Volume /></div>
          {mode === "normal" && <QueueSheet />}
        </div>
      </div>
      {error && <Alert variant="destructive" className="absolute bottom-full left-1/2 mb-2 w-max max-w-[90vw] -translate-x-1/2"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
    </footer>
  );
}

export function PlaybackHistory() {
  const { history, play, enqueue, clearHistory } = usePlayer();
  return <section className="flex flex-col gap-5 pb-8">
    <header className="flex items-center justify-between gap-3">
      <h1 className="text-3xl font-semibold tracking-tight">最近播放</h1>
      <AlertDialog>
        <AlertDialogTrigger disabled={!history.length} render={<Button variant="outline" />}>清空历史</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>清空播放历史？</AlertDialogTitle><AlertDialogDescription>清除本设备的最近播放记录。</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogCancel variant="destructive" onClick={clearHistory}>清空</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </header>
    {history.length ? <ItemGroup className="gap-2">
      {history.map((track, index) => <Item key={`${track.source ?? ""}:${track.id}:${index}`} role="listitem" variant="outline" size="xs" className="min-w-0 flex-nowrap">
        <Button variant="ghost" className="h-auto min-w-0 flex-1 justify-start gap-3 text-left" onClick={() => { void play(track, history); }}>
          <Artwork track={track} className="size-10" />
          <span className="min-w-0">
            <span className="block truncate">{track.title}</span>
            <span className="block truncate text-xs text-muted-foreground">{artistNames(track)}</span>
          </span>
        </Button>
        <ItemActions><Button size="sm" variant="ghost" onClick={() => enqueue(track)}>加入队列</Button></ItemActions>
      </Item>)}
    </ItemGroup> : <Empty><EmptyHeader><EmptyMedia variant="icon"><History /></EmptyMedia><EmptyTitle>暂无播放记录</EmptyTitle><EmptyDescription>播放过的歌曲会显示在这里。</EmptyDescription></EmptyHeader></Empty>}
  </section>;
}
