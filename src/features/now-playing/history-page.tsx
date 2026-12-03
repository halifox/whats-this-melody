"use client";

import { useState } from "react";
import { History, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ItemGroup } from "@/components/ui/item";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { usePlayer } from "@/features/player/player-context";
import { TrackListItem } from "./track-display";
import { trackRowKeys } from "./track-row-keys";

export function PlaybackHistory() {
  const { history, play, enqueue, clearHistory } = usePlayer();
  const keys = trackRowKeys(history);
  const [confirmClear, setConfirmClear] = useState(false);
  return <section className="flex flex-col gap-5 pb-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h1 className="text-3xl font-semibold tracking-tight">最近播放</h1>
        <span className="text-sm text-muted-foreground">共 {history.length} 首</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!history.length} onClick={() => {
          const first = history[0];
          if (first) void play(first, history);
        }}><Play data-icon="inline-start" />播放全部</Button>
        <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
          <AlertDialogTrigger disabled={!history.length} render={<Button variant="outline" />}>清空历史</AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader><AlertDialogTitle>清空播放历史？</AlertDialogTitle><AlertDialogDescription>清除本设备的最近播放记录。</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => {
                clearHistory();
                setConfirmClear(false);
              }}>清空</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </header>
    {history.length ? <ItemGroup className="gap-2">
      {history.map((track, index) => <TrackListItem key={keys[index]} track={track}
        onPlay={() => { void play(track, history); }}>
        <Button size="sm" variant="ghost" onClick={() => enqueue(track)}>加入队列</Button>
      </TrackListItem>)}
    </ItemGroup> : <Empty><EmptyHeader><EmptyMedia variant="icon"><History /></EmptyMedia><EmptyTitle>暂无播放记录</EmptyTitle><EmptyDescription>播放过的歌曲会显示在这里。</EmptyDescription></EmptyHeader></Empty>}
  </section>;
}
