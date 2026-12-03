"use client";

import type { MouseEvent } from "react";
import { flushSync } from "react-dom";
import { ArrowDown, ArrowUp, ListMusic, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ItemGroup } from "@/components/ui/item";
import { usePlayer } from "@/features/player/player-context";
import { TrackListItem } from "./track-display";
import { trackRowKeys } from "./track-row-keys";

export function QueuePage() {
  const { queue, index, playAt, removeAt, clearQueue, move } = usePlayer();
  const keys = trackRowKeys(queue);

  function moveFocused(event: MouseEvent<HTMLButtonElement>, from: number, to: number) {
    const button = event.currentTarget;
    const row = button.closest('[role="listitem"]');
    flushSync(() => move(from, to));
    // Keep keyboard focus on the same queue instance when a direction becomes disabled.
    if (button.disabled) row?.querySelector<HTMLButtonElement>('button[aria-label^="上移"]:not(:disabled), button[aria-label^="下移"]:not(:disabled)')?.focus();
  }

  return <section aria-labelledby="queue-title" className="flex min-w-0 flex-col gap-5 pb-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-col gap-1">
        <h1 id="queue-title" className="text-3xl font-semibold tracking-tight">播放队列</h1>
        <p className="text-sm text-muted-foreground">{queue.length} 首歌曲</p>
      </div>
      <Button variant="outline" disabled={!queue.length} onClick={clearQueue}>清空队列</Button>
    </header>
    {queue.length ? <ItemGroup aria-label="队列歌曲" className="gap-2">
      {queue.map((track, itemIndex) => <TrackListItem key={keys[itemIndex]}
        track={track} current={itemIndex === index} onPlay={() => { void playAt(itemIndex); }}>
        <Button size="icon-sm" variant="ghost" disabled={itemIndex === 0} aria-label={`上移 ${track.title}`} onClick={(event) => moveFocused(event, itemIndex, itemIndex - 1)}><ArrowUp /></Button>
        <Button size="icon-sm" variant="ghost" disabled={itemIndex === queue.length - 1} aria-label={`下移 ${track.title}`} onClick={(event) => moveFocused(event, itemIndex, itemIndex + 1)}><ArrowDown /></Button>
        <Button size="icon-sm" variant="ghost" aria-label={`移除 ${track.title}`} onClick={() => { void removeAt(itemIndex); }}><X /></Button>
      </TrackListItem>)}
    </ItemGroup> : <Empty><EmptyHeader><EmptyMedia variant="icon"><ListMusic /></EmptyMedia><EmptyTitle>队列为空</EmptyTitle><EmptyDescription>从歌曲列表添加音乐，或播放一张歌单。</EmptyDescription></EmptyHeader></Empty>}
  </section>;
}
