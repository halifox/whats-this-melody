"use client";

import { useEffect, useId, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import { ArrowDown, ArrowUp, LocateFixed, GripVertical, ListMusic, X } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia } from "@/components/ui/item";
import { usePlayer } from "@/features/player/player-context";
import { cn } from "cn";
import { Artwork } from "./track-display";
import { artistNames } from "./track-text";
import { trackRowKeys } from "./track-row-keys";

type Drag = { pointer: number; from: number; to: number; startY: number; y: number; active: boolean; queue: ReturnType<typeof usePlayer>["queue"] };

export function QueuePage({ inSheet = false }: { inSheet?: boolean }) {
  const { queue, index, playAt, removeAt, clearQueue, move } = usePlayer();
  const titleId = useId();
  const instructionsId = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const keys = trackRowKeys(queue);
  const list = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<{ from: number; to: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    const cancel = () => { drag.current = null; setPreview(null); };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !drag.current) return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
      setAnnouncement("已取消排序");
    };
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", cancel);
    return () => { window.removeEventListener("keydown", escape, true); window.removeEventListener("blur", cancel); };
  }, []);

  function updateTarget(current: Drag) {
    const rows = list.current?.querySelectorAll<HTMLElement>("[data-queue-row]");
    if (!rows?.length) return;
    let low = 0;
    let high = rows.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (current.y < rows[middle].getBoundingClientRect().bottom) high = middle;
      else low = middle + 1;
    }
    const target = low;
    current.to = target;
    setPreview((previous) => previous?.from === current.from && previous.to === target ? previous : { from: current.from, to: target });
  }

  useEffect(() => {
    if (!preview) return;
    let frame = 0;
    const tick = () => {
      const current = drag.current;
      const scroll = viewport.current ?? document.getElementById("main-content");
      if (current?.active && scroll) {
        const bounds = scroll.getBoundingClientRect();
        const edge = 48;
        const delta = current.y < bounds.top + edge ? -Math.min(14, (bounds.top + edge - current.y) / 3)
          : current.y > bounds.bottom - edge ? Math.min(14, (current.y - bounds.bottom + edge) / 3) : 0;
        if (delta) { scroll.scrollBy(0, delta); updateTarget(current); }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [preview]);

  function startDrag(event: PointerEvent<HTMLButtonElement>, from: number) {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    drag.current = { pointer: event.pointerId, from, to: from, startY: event.clientY, y: event.clientY, active: false, queue };
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    current.y = event.clientY;
    if (Math.abs(current.y - current.startY) >= 4) current.active = true;
    if (current.active) updateTarget(current);
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>, cancel = false) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    drag.current = null;
    setPreview(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!cancel && current.active && current.queue === queue && current.from !== current.to) {
      move(current.from, current.to);
      setAnnouncement(`已将 ${queue[current.from].title} 移至第 ${current.to + 1} 项`);
    }
  }

  function moveFocused(event: MouseEvent<HTMLButtonElement>, from: number, to: number) {
    const button = event.currentTarget;
    const row = button.closest('[role="listitem"]');
    flushSync(() => move(from, to));
    if (button.disabled) row?.querySelector<HTMLButtonElement>('button[aria-label^="上移"]:not(:disabled), button[aria-label^="下移"]:not(:disabled)')?.focus();
  }

  function locateCurrent() {
    const row = list.current?.querySelector<HTMLElement>('[data-queue-current]');
    const trackButton = row?.querySelector<HTMLButtonElement>('button[aria-current]');
    row?.scrollIntoView({ block: "center", inline: "nearest" });
    trackButton?.focus({ preventScroll: true });
  }

  return <section aria-labelledby={inSheet ? undefined : titleId} className={cn("flex min-w-0 flex-col gap-5 pb-8", inSheet && "min-h-0 flex-1 gap-3 pb-0")}>
    <header className={cn("flex flex-wrap items-center justify-between gap-3", inSheet && "px-4")}>
      <div className="flex flex-col gap-1">
        {!inSheet && <h1 id={titleId} className="text-3xl font-semibold tracking-tight">播放队列</h1>}
        <p className="text-sm text-muted-foreground">{queue.length} 首歌曲</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={index < 0} onClick={locateCurrent}><LocateFixed data-icon="inline-start" />定位当前歌曲</Button>
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogTrigger disabled={!queue.length} render={<Button variant="outline" size="sm" />}>清空队列</AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader><AlertDialogTitle>清空播放队列？</AlertDialogTitle><AlertDialogDescription>将移除队列中的全部歌曲并停止播放。</AlertDialogDescription></AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => { clearQueue(); setConfirmOpen(false); }}>确认清空</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </header>
    <p id={instructionsId} className="sr-only">拖动手柄调整顺序，按 Escape 取消；也可使用上移和下移按钮。</p>
    <p role="status" aria-live="polite" className="sr-only">{announcement}</p>
    <div ref={inSheet ? viewport : undefined} className={cn(inSheet && "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4")}>
    {queue.length ? <ItemGroup ref={list} aria-label="队列歌曲" className="gap-2">
      {queue.map((track, itemIndex) => <Item key={keys[itemIndex]} role="listitem" data-queue-row={keys[itemIndex]}
        data-queue-current={itemIndex === index ? "" : undefined} data-queue-dragging={preview?.from === itemIndex} data-queue-drop-target={preview?.to === itemIndex}
        variant={itemIndex === index ? "muted" : "outline"} size="sm"
        className={cn("flex-nowrap gap-2", preview?.from === itemIndex && "opacity-50", preview?.to === itemIndex && "ring-2 ring-primary")}>
        <Button size="icon-sm" variant="ghost" className="shrink-0 touch-none cursor-grab active:cursor-grabbing" aria-label={`拖动 ${track.title}`} aria-describedby={instructionsId}
          onPointerDown={(event) => startDrag(event, itemIndex)} onPointerMove={moveDrag} onPointerUp={(event) => endDrag(event)} onPointerCancel={(event) => endDrag(event, true)} onLostPointerCapture={(event) => { if (drag.current?.pointer === event.pointerId) { drag.current = null; setPreview(null); } }}><GripVertical /></Button>
        <ItemMedia><Artwork track={track} className="size-9 sm:size-10" /></ItemMedia>
        <ItemContent className="min-w-0">
          <button type="button" className="grid min-w-0 gap-0.5 text-left text-base font-normal" aria-label={`${track.title} ${artistNames(track)}`} aria-current={itemIndex === index ? "true" : undefined} onClick={() => { void playAt(itemIndex); }}>
            <span className="truncate">{track.title}</span>
            <span className="truncate text-xs text-muted-foreground">{artistNames(track)}</span>
          </button>
        </ItemContent>
        <ItemActions className="shrink-0 gap-0">
          <Button size="icon-sm" variant="ghost" disabled={itemIndex === 0} aria-label={`上移 ${track.title}`} onClick={(event) => moveFocused(event, itemIndex, itemIndex - 1)}><ArrowUp /></Button>
          <Button size="icon-sm" variant="ghost" disabled={itemIndex === queue.length - 1} aria-label={`下移 ${track.title}`} onClick={(event) => moveFocused(event, itemIndex, itemIndex + 1)}><ArrowDown /></Button>
          <Button size="icon-sm" variant="ghost" aria-label={`移除 ${track.title}`} onClick={() => { void removeAt(itemIndex); }}><X /></Button>
        </ItemActions>
      </Item>)}
    </ItemGroup> : <Empty><EmptyHeader><EmptyMedia variant="icon"><ListMusic /></EmptyMedia><EmptyTitle>队列为空</EmptyTitle><EmptyDescription>从歌曲列表添加音乐，或播放一张歌单。</EmptyDescription></EmptyHeader></Empty>}
    </div>
  </section>;
}
