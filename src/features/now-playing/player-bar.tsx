'use client'

import { lazy, Suspense, useState } from "react";
import { Dialog, DialogClose, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { PlayerDialogContent } from "./player-dialog";
import { ChevronUp, CircleAlert, Heart, SlidersHorizontal, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useCoverVisible, usePreferences } from "@/features/settings/preferences";
import { findLyricIndex } from "./lyrics";
import { useLyricPreferences } from "./lyric-preferences";
import { useFilteredLyrics, useTrackLyrics } from "./lyric-query";
import { useLyricClockOffset, useLyricText } from "./lyric-text";
import { useLibrary } from "@/features/library/library-context";
import { usePlayer } from "@/features/player/player-context";
import { Progress, QualitySelector, Transport, Volume } from "./player-controls";
import { Artwork } from "./track-display";
import { QueueLink } from "./queue-link";
import { Separator } from "@/components/ui/separator";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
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
  const [expanded, setExpanded] = useState(false);
  const coverVisible = useCoverVisible("player");
  const { barLyricShow } = usePreferences();
  const lyrics = useTrackLyrics(current, barLyricShow);
  const lines = useFilteredLyrics(lyrics);
  const lyricSettings = useLyricPreferences();
  const transform = useLyricText(lyricSettings);
  const offset = useLyricClockOffset(current, outputLatency);
  const currentLyric = lines[findLyricIndex(lines, position * 1000 + offset)]?.text;
  return (
    <footer role="contentinfo" className="@container/player relative shrink-0 bg-background" aria-label="播放器">
      <Separator />
      <div className="mx-auto grid max-w-screen-2xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] @min-[660px]/player:px-6 @min-[1000px]/player:grid-cols-[minmax(0,1fr)_minmax(320px,420px)_minmax(0,1fr)] @min-[1000px]/player:gap-x-3 @min-[1000px]/player:py-3">
        <div data-player-zone="track" className="flex min-w-0 items-center gap-1">
          <Dialog open={expanded} onOpenChange={setExpanded}>
            <DialogTrigger data-player-open aria-label="打开正在播放" title="展开播放器"
              render={<Button variant="ghost" size="lg" className="min-h-11 min-w-0 shrink justify-start px-1.5" />}>
              {coverVisible && <Artwork track={current} className="size-9 sm:size-10" />}
              <span className="grid min-w-0 gap-0.5 text-left">
                <span className="truncate text-base font-normal">{current?.title ?? "尚未播放"}</span>
                {current && <span className="truncate text-xs font-normal text-muted-foreground">{barLyricShow && currentLyric ? transform(currentLyric) : artistNames(current)}</span>}
              </span>
              <ChevronUp data-icon="inline-end" />
            </DialogTrigger>
            <PlayerDialogContent>
              <DialogTitle className="sr-only">正在播放</DialogTitle>
              <Suspense fallback={<div role="status" aria-label="正在加载播放器" className="flex flex-col gap-4 p-6"><DialogClose data-player-close aria-label="关闭正在播放" render={<Button variant="ghost" size="icon" className="self-end" />}><X /></DialogClose><Skeleton className="h-8 w-40" /><Skeleton className="h-56 w-full" /></div>}>
                <NowPlaying />
              </Suspense>
            </PlayerDialogContent>
          </Dialog>
          <LikeCurrentTrack />
        </div>
        <div data-player-zone="transport" className="contents @min-[1000px]/player:flex @min-[1000px]/player:min-w-0 @min-[1000px]/player:items-center @min-[1000px]/player:gap-2">
          <Transport className="shrink-0 justify-self-end" />
          <Progress className="flex-1 gap-1 @min-[660px]/player:gap-2" />
        </div>
        <div data-player-zone="options" className="flex min-w-0 items-center justify-end gap-1">
          <div className="hidden items-center gap-1 @min-[660px]/player:flex">
            <QualitySelector />
            <Volume />
          </div>
          <Popover>
            <PopoverTrigger render={<Button variant="ghost" size="icon" className="@min-[660px]/player:hidden" aria-label="音量与音质" title="音量与音质" />}>
              <SlidersHorizontal />
            </PopoverTrigger>
            <PopoverContent side="top" align="end" className="w-56">
              <PopoverTitle>音量与音质</PopoverTitle>
              <Volume className="w-full" />
              <QualitySelector />
            </PopoverContent>
          </Popover>
          {mode === "normal" && <QueueLink />}
        </div>
      </div>
      {error && <Alert variant="destructive" className="absolute bottom-full left-1/2 mb-2 w-max max-w-[90vw] -translate-x-1/2"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
    </footer>
  );
}
