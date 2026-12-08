'use client'

import { useLayoutEffect, useRef, useState } from "react";
import { Dialog, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { NowPlaying } from "./now-playing";
import { PlayerDialogContent } from "./player-dialog";
import { ChevronUp, CircleAlert, Heart, SlidersHorizontal } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useCoverVisible } from "@/features/settings/preferences";
import { useLibrary } from "@/features/library/library-context";
import { usePlayer } from "@/features/player/player-context";
import { QqSongLikeButton } from "@/features/qq/qq-library";
import { Progress, QualitySelector, Transport, Volume } from "./player-controls";
import { Artwork } from "./track-display";
import { QueueLink } from "./queue-link";
import { Separator } from "@/components/ui/separator";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { artistNames } from "./track-text";


function LikeCurrentTrack() {
  const { current } = usePlayer();
  const { likedSongIds, toggleSongLike } = useLibrary();
  if (current?.source === "qq") return <QqSongLikeButton track={current} />;
  if (!current || (current.source && current.source !== "netease")) return null;
  const liked = likedSongIds.has(current.id);
  const label = liked ? "取消喜欢" : "喜欢";
  return <Button size="icon" variant={liked ? "secondary" : "ghost"} aria-pressed={liked} aria-label={label} title={label}
    onClick={() => { void toggleSongLike(current.id); }}><Heart className={liked ? "fill-current text-primary" : undefined} /></Button>;
}

export function PlayerBar() {
  const { current, mode, error } = usePlayer();
  const [expanded, setExpanded] = useState(false);
  const [soundOpen, setSoundOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const soundTrigger = useRef<HTMLButtonElement>(null);
  const coverVisible = useCoverVisible("player");

  useLayoutEffect(() => {
    const player = bar.current;
    if (!player) return;
    const root = document.documentElement;
    const updateLayout = () => {
      const inset = Math.max(0, window.innerHeight - player.getBoundingClientRect().top);
      root.style.setProperty("--music-player-inset", `${inset}px`);
      if (!soundTrigger.current?.getClientRects().length) setSoundOpen(false);
    };
    updateLayout();
    const observer = new ResizeObserver(updateLayout);
    observer.observe(player);
    window.addEventListener("resize", updateLayout);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateLayout);
      root.style.removeProperty("--music-player-inset");
    };
  }, []);

  return (
    <footer ref={bar} role="contentinfo" className="@container/player relative shrink-0 bg-background" aria-label="播放器">
      <Separator />
      {error && <div className="mx-auto max-w-screen-2xl px-3 pt-2 @min-[660px]/player:px-6">
        <Alert variant="destructive"><CircleAlert /><AlertDescription className="wrap-anywhere">{error}</AlertDescription></Alert>
      </div>}
      <div className="mx-auto grid max-w-screen-2xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] @min-[660px]/player:px-6 @min-[1000px]/player:grid-cols-[minmax(0,1fr)_minmax(320px,420px)_minmax(0,1fr)] @min-[1000px]/player:gap-x-3 @min-[1000px]/player:py-3">
        <div data-player-zone="track" className="flex min-w-0 items-center gap-1">
          <Dialog open={expanded} onOpenChange={setExpanded}>
            <DialogTrigger data-player-open aria-label="打开正在播放" title="展开播放器"
              render={<Button variant="ghost" size="lg" className="min-h-11 min-w-0 shrink justify-start px-1.5" />}>
              {coverVisible && <Artwork track={current} className="size-9 sm:size-10" />}
              <span className="grid min-w-0 gap-0.5 text-left">
                <span className="truncate text-base font-normal">{current?.title ?? "尚未播放"}</span>
                {current && <span className="truncate text-xs font-normal text-muted-foreground">{artistNames(current)}</span>}
              </span>
              <ChevronUp data-icon="inline-end" />
            </DialogTrigger>
            <PlayerDialogContent>
              <DialogTitle className="sr-only">正在播放</DialogTitle>
              <NowPlaying onClose={() => setExpanded(false)} />
            </PlayerDialogContent>
          </Dialog>
          <LikeCurrentTrack />
        </div>
        <div data-player-zone="transport" className="contents @min-[1000px]/player:flex @min-[1000px]/player:min-w-0 @min-[1000px]/player:items-center @min-[1000px]/player:gap-2">
          <Transport className="shrink-0 justify-self-end" />
          <Progress className="flex-1 gap-1 @min-[660px]/player:gap-2" />
        </div>
        <div data-player-zone="options" className="flex min-w-0 items-center justify-end gap-1">
          <div className="hidden min-w-0 items-center gap-1 @min-[660px]/player:flex">
            <QualitySelector />
            <Volume className="shrink-0" />
          </div>
          <Popover open={soundOpen} onOpenChange={setSoundOpen}>
            <PopoverTrigger render={<Button ref={soundTrigger} variant="ghost" size="icon" className="@min-[660px]/player:hidden" aria-label="音量与音质" title="音量与音质" />}>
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
    </footer>
  );
}
