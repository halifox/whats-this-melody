'use client'

import { lazy, Suspense, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent } from "react";
import { AudioLines, CircleAlert, Clipboard, Download, Focus, ListMusic, Maximize, MessageCircle, Minimize, SlidersHorizontal, ChevronDown, Ellipsis } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field";
import { PlayerScrollArea } from "./player-scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { equalizerFrequencies, usePlayer } from "@/features/player/player-context";
import { SongLibraryActions } from "@/features/library/library-controls";
import { useFilteredLyrics, useTrackLyrics } from "./lyric-query";
import { exportLrc, type LyricLine } from "./lyrics";
import { DownloadTracksButton } from "./downloads";
import { saveFile } from "./file-download";
import { Progress, QualitySelector, Transport, Volume } from "./player-controls";
import { QueueLink } from "./queue-link";
import { Artwork } from "./track-display";
import { artistNames, formatTime } from "./track-text";
import { resolveStreamingArtwork } from "@/features/streaming/servers";
import { useCoverVisible, usePreferences } from "@/features/settings/preferences";
import { changeLyricPreference, lyricOffsetKey, useLyricPreferences, type LyricPreferences } from "./lyric-preferences";
import { CurrentLyrics } from "./current-lyrics";
import { LyricSettings } from "./lyric-settings";
import { lyricTextLines, useLyricClockOffset, useLyricText } from "./lyric-text";
import type { PlayerTrack } from "@/features/player/engine/player";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { AnimatedPlayerBackdrop } from "./player-appearance";
import { useCoverPalette } from "@/features/cover-motion/cover-palette";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePlayerAppearance } from "./player-appearance-preferences";

import { useSongCommentCount } from "@/features/media/comment-queries";

const CommentPanel = lazy(() => import("@/features/media/comments").then(({ CommentPanel }) => ({ default: CommentPanel })));

const speeds = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((speed) => ({ value: String(speed), label: `${speed}×` }));

const equalizerPresets = [
  { name: "原声", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { name: "流行", gains: [-1, -1, 0, 2, 4, 4, 2, 1, -1, 1] },
  { name: "摇滚", gains: [5, 3, 3, 1, 0, -1, 0, 2, 3, 5] },
  { name: "人声", gains: [-2, -1, 0, 2, 4, 4, 2, 0, -1, -2] },
  { name: "重低音", gains: [6, 6, 8, 2, 0, 0, 0, 0, 0, 0] },
];

function Equalizer() {
  const { equalizer, equalizerActive, setEqualizer, status } = usePlayer();
  const id = useId();
  if (!("AudioContext" in window)) return null;
  const preset = equalizerPresets.find(({ gains }) => gains.every((gain, index) => gain === equalizer.gains[index]));
  return <Accordion>
    <AccordionItem value="equalizer">
      <AccordionTrigger>均衡器</AccordionTrigger>
      <AccordionContent>
        <FieldGroup className="gap-4">
          <Field orientation="horizontal">
            <FieldLabel htmlFor={`${id}-enabled`}>启用均衡器</FieldLabel>
            <Switch id={`${id}-enabled`} checked={equalizer.enabled} onCheckedChange={(enabled) => setEqualizer({ ...equalizer, enabled })} />
          </Field>
          {equalizer.enabled && !equalizerActive && status === "playing" && <Alert><AlertDescription>当前音源以浏览器原生模式播放。</AlertDescription></Alert>}
          <ToggleGroup aria-label="均衡器预设" variant="outline" size="sm" value={preset ? [preset.name] : []} onValueChange={([name]) => {
            const next = equalizerPresets.find((option) => option.name === name);
            if (next) setEqualizer({ enabled: true, gains: next.gains });
          }}>
            {equalizerPresets.map(({ name }) => <ToggleGroupItem key={name} value={name} disabled={!equalizer.enabled}>{name}</ToggleGroupItem>)}
          </ToggleGroup>
          <FieldGroup className="grid grid-cols-2 gap-3">
            {equalizerFrequencies.map((frequency, index) => <Field key={frequency} className="gap-2" data-disabled={!equalizer.enabled}>
              <div className="flex justify-between gap-1">
                <FieldTitle id={`${id}-${frequency}`}><span aria-hidden="true">{frequency >= 1000 ? `${frequency / 1000} kHz` : `${frequency} Hz`}</span><span className="sr-only">{frequency} Hz 增益</span></FieldTitle>
                <span className="tabular-nums text-muted-foreground">{equalizer.gains[index]} dB</span>
              </div>
              <Slider aria-labelledby={`${id}-${frequency}`} value={[equalizer.gains[index]]} min={-12} max={12} step={0.5} disabled={!equalizer.enabled}
                onValueChange={(value) => {
                  if (!Array.isArray(value)) return;
                  const gains = [...equalizer.gains];
                  gains[index] = value[0];
                  setEqualizer({ ...equalizer, gains });
                }} />
            </Field>)}
          </FieldGroup>
        </FieldGroup>
      </AccordionContent>
    </AccordionItem>
  </Accordion>;
}

function PlaybackSettings({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { rate, setRate, range, position, duration, setRange } = usePlayer();
  const [start, setStart] = useState<number>();
  const id = useId();
  const pointA = range?.start ?? start;
  return (
    <Dialog open={open} onOpenChange={(open) => { onOpenChange(open); if (!open) setStart(undefined); }}>
      <DialogContent className="max-h-[86dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>播放设置</DialogTitle><DialogDescription>调整播放速度，或连续播放选定的片段。</DialogDescription></DialogHeader>
        <FieldGroup className="gap-4">
          <Field orientation="horizontal">
            <FieldLabel htmlFor={`${id}-speed`}>播放速度</FieldLabel>
            <Select value={String(rate)} items={speeds} onValueChange={(value) => { if (value) setRate(Number(value)); }}>
              <SelectTrigger id={`${id}-speed`} aria-label="播放速度"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup>{speeds.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
            </Select>
          </Field>
          <Field orientation="horizontal">
            <FieldLabel htmlFor={`${id}-custom-speed`}>自定义倍速</FieldLabel>
            <Input id={`${id}-custom-speed`} type="number" className="w-24" min={0.25} max={4} step={0.05} key={rate} defaultValue={rate} onBlur={(event) => {
              const next = event.currentTarget.valueAsNumber;
              if (Number.isFinite(next)) setRate(Math.min(4, Math.max(0.25, next)));
            }} />
          </Field>
        </FieldGroup>
        <Separator />
        <FieldSet>
          <FieldLegend variant="label">A–B 循环</FieldLegend>
          <p className="tabular-nums text-muted-foreground">{pointA === undefined ? "—" : formatTime(pointA)} → {range ? formatTime(range.end) : "—"}</p>
          <Progress allowSnap={false} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!duration || position >= duration} onClick={() => { setRange(undefined); setStart(position); }}>设定 A 点</Button>
            <Button variant="outline" disabled={pointA === undefined || position <= pointA || position - pointA < 0.25} onClick={() => { if (pointA !== undefined) setRange({ start: pointA, end: position }); }}>设定 B 点</Button>
            <Button variant="ghost" disabled={pointA === undefined} onClick={() => { setRange(undefined); setStart(undefined); }}>清除</Button>
          </div>
        </FieldSet>
        <Equalizer />
      </DialogContent>
    </Dialog>
  );
}

function CopyLyrics({ lines, settings, track }: {
  lines: readonly LyricLine[];
  settings: LyricPreferences;
  track: PlayerTrack;
}) {
  const id = useId();
  const [selection, setSelection] = useState<Set<number>>(() => new Set());
  const [feedback, setFeedback] = useState("");
  const [copyFailed, setCopyFailed] = useState(false);
  const [credit, setCredit] = useState(true);
  const transform = useLyricText(settings);

  async function copy() {
    const text = lines.flatMap((line, index) => selection.has(index)
      ? [lyricTextLines(line, settings).map((text) => transform(text)).join("\n")] : []).join("\n\n");
    try {
      await navigator.clipboard.writeText(credit ? `${text}\n\n——《${track.title}》 · ${artistNames(track)}` : text);
      setCopyFailed(false);
      setFeedback("已复制歌词");
    } catch {
      setCopyFailed(true);
      setFeedback("浏览器未允许访问剪贴板");
    }
  }

  return <Dialog onOpenChange={(open) => { if (open) { setSelection(new Set()); setFeedback(""); } }}>
    <DialogTrigger disabled={!lines.length} render={<Button variant="outline" />}><Clipboard data-icon="inline-start" />复制歌词</DialogTrigger>
    <DialogContent>
      <DialogHeader><DialogTitle>复制歌词</DialogTitle><DialogDescription>选择要复制的歌词行。</DialogDescription></DialogHeader>
      <PlayerScrollArea label="选择歌词行" className="h-[min(42dvh,24rem)]">
        <FieldGroup className="gap-3 pr-3">
          {lines.map((line, index) => <Field key={`${line.start}:${index}`} orientation="horizontal">
            <Checkbox id={`${id}-line-${index}`} checked={selection.has(index)} onCheckedChange={(checked) => {
              const next = new Set(selection);
              if (checked) next.add(index);
              else next.delete(index);
              setSelection(next);
            }} />
            <FieldLabel htmlFor={`${id}-line-${index}`} className="whitespace-pre-line">{lyricTextLines(line, settings).map((text) => transform(text)).join("\n")}</FieldLabel>
          </Field>)}
        </FieldGroup>
      </PlayerScrollArea>
      <Field orientation="horizontal">
        <Checkbox id={`${id}-credit`} checked={credit} onCheckedChange={setCredit} />
        <FieldLabel htmlFor={`${id}-credit`}>附上歌曲和歌手</FieldLabel>
      </Field>
      {feedback && <Alert variant={copyFailed ? "destructive" : "default"} role={copyFailed ? "alert" : "status"}><AlertDescription>{feedback}</AlertDescription></Alert>}
      <DialogFooter>
        <Button variant="outline" onClick={() => setSelection(selection.size === lines.length ? new Set() : new Set(lines.map((_, index) => index)))}>{selection.size === lines.length ? "取消全选" : "全选"}</Button>
        <Button disabled={!selection.size} onClick={() => { void copy(); }}>复制（{selection.size}）</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

function LyricOptions({ settings, lines, yrc, ttml, track, open, onOpenChange }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: LyricPreferences;
  lines: readonly LyricLine[];
  yrc: string;
  ttml: string;
  track: PlayerTrack;
}) {
  const { showCopyLyrics, showLyricOffset } = usePlayerAppearance();
  const key = lyricOffsetKey(track);
  const offset = settings.offsets[key] ?? 0;
  const transform = useLyricText(settings);
  const filename = track.title.replace(/[\\/:*?"<>|]/g, "_");

  function setOffset(value: number) {
    const offsets = { ...settings.offsets };
    if (value) offsets[key] = value;
    else delete offsets[key];
    changeLyricPreference("offsets", offsets);
  }

  function exportLyrics(format: "lrc" | "yrc" | "ttml") {
    const adjusted = lines.map((line) => ({
      ...line,
      text: transform(line.text),
      translation: line.translation && transform(line.translation),
      romanization: line.romanization && transform(line.romanization),
      start: Math.max(0, line.start - offset),
    }));
    const content = format === "ttml" ? ttml : format === "yrc" ? yrc : exportLrc(adjusted, settings);
    saveFile(new Blob([content], { type: "text/plain;charset=utf-8" }), `${filename}.${format}`);
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[86dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>歌词设置</DialogTitle><DialogDescription>同步方式、翻译和显示样式。</DialogDescription></DialogHeader>
      <div className="grid gap-4">
        {showLyricOffset && <FieldSet>
          <FieldLegend variant="label">本首歌词偏移</FieldLegend>
          <div className="flex items-center gap-2">
            <Button size="icon-sm" variant="outline" aria-label={`歌词延后 ${settings.offsetStep} 毫秒`} onClick={() => setOffset(offset - settings.offsetStep)}>−</Button>
            <Button size="sm" variant="ghost" title="重置偏移" aria-label={`重置歌词偏移，当前 ${offset} 毫秒`} onClick={() => setOffset(0)} className="tabular-nums">{offset} ms</Button>
            <Button size="icon-sm" variant="outline" aria-label={`歌词提前 ${settings.offsetStep} 毫秒`} onClick={() => setOffset(offset + settings.offsetStep)}>+</Button>
          </div>
        </FieldSet>}
        <LyricSettings compact />
        <Separator />
        <div className="flex flex-wrap gap-2">
          {showCopyLyrics && <CopyLyrics key={key} track={track} lines={lines} settings={settings} />}
          <Button variant="outline" disabled={!lines.length} onClick={() => exportLyrics("lrc")}><Download data-icon="inline-start" />LRC</Button>
          {yrc && <Button variant="outline" onClick={() => exportLyrics("yrc")}><Download data-icon="inline-start" />YRC</Button>}
          {ttml && <Button variant="outline" onClick={() => exportLyrics("ttml")}><Download data-icon="inline-start" />TTML</Button>}
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}

const compactPlayer = "(width < 64rem)";

function subscribeToPlayerWidth(notify: () => void) {
  const query = window.matchMedia(compactPlayer);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

export function NowPlaying({ onClose }: { onClose: () => void }) {
  const { current, mode, position, seek, error, outputLatency, status, getLowFrequencyLevel } = usePlayer();
  const [playbackOpen, setPlaybackOpen] = useState(false);
  const [lyricOpen, setLyricOpen] = useState(false);
  const { countDownShow, playerType, playerBackgroundType, dynamicCover } = usePreferences();
  const lyrics = useTrackLyrics(current);
  const settings = useLyricPreferences();
  const [mobilePage, setMobilePage] = useState<"track" | "lyrics">("track");
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [focus, setFocus] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [idle, setIdle] = useState(false);
  const appearance = usePlayerAppearance();
  const coverVisible = useCoverVisible("player");
  const compact = useSyncExternalStore(subscribeToPlayerWidth, () => window.matchMedia(compactPlayer).matches, () => false);
  const commentsId = useId();
  const ownsFullscreen = useRef(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const swipeStart = useRef<{ pointer: number; x: number; y: number } | undefined>(undefined);
  const swipeTime = useRef(0);
  const cover = current?.source === "streaming" ? resolveStreamingArtwork(current) : current?.cover;
  const lines = useFilteredLyrics(lyrics);
  const offset = useLyricClockOffset(current, outputLatency);
  const online = !current?.source || current.source === "netease" || current.source === "radio";
  const commentsAvailable = online && appearance.showComments;
  const commentId = current?.commentId ?? current?.id ?? "";
  const commentType = current?.commentType === 4 ? 4 : 0;
  const commentCount = useSongCommentCount(commentId, commentType, commentsAvailable && appearance.showCommentCount);
  const showComments = commentsAvailable && commentsOpen && !focus;
  const commentMode = compact || !lines.length ? "fullscreen" : appearance.commentDisplayMode;
  const showTrack = !focus && (showComments ? commentMode === "right" : !compact || mobilePage === "track");
  const showLyrics = showComments ? commentMode === "left" : focus || !compact || mobilePage === "lyrics";
  const canSwipe = compact && !focus && !showComments;

  useEffect(() => {
    function onFullscreenChange() {
      if (!document.fullscreenElement) ownsFullscreen.current = false;
      setFullscreen(ownsFullscreen.current && document.fullscreenElement === document.documentElement);
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      const shouldExit = ownsFullscreen.current && document.fullscreenElement === document.documentElement;
      ownsFullscreen.current = false;
      if (shouldExit) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    if (!appearance.autoHideControls || compact) return;
    idleTimer.current = setTimeout(() => setIdle(true), 3000);
    return () => clearTimeout(idleTimer.current);
  }, [appearance.autoHideControls, compact]);

  function wakeControls() {
    if (!appearance.autoHideControls || compact) return;
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), 3000);
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => undefined);
      return;
    }
    // Body-level dialog portals need to remain within the fullscreen element.
    ownsFullscreen.current = true;
    try {
      await document.documentElement.requestFullscreen();
      if (!ownsFullscreen.current && document.fullscreenElement === document.documentElement) await document.exitFullscreen();
    } catch {
      ownsFullscreen.current = false;
    }
  }

  function startSwipe(event: PointerEvent<HTMLDivElement>) {
    if (!canSwipe || event.pointerType !== "touch" || !event.isPrimary) return;
    swipeTime.current = 0;
    swipeStart.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function finishSwipe(event: PointerEvent<HTMLDivElement>) {
    const start = swipeStart.current;
    if (!start || start.pointer !== event.pointerId) return;
    swipeStart.current = undefined;
    const distance = event.clientX - start.x;
    if (!canSwipe || Math.abs(distance) < 48 || Math.abs(distance) < Math.abs(event.clientY - start.y) * 1.4) return;
    swipeTime.current = performance.now();
    setMobilePage(distance < 0 ? "lyrics" : "track");
  }

  const palette = useCoverPalette(coverVisible && ["color", "animation"].includes(playerBackgroundType) ? cover : undefined);

  if (!current) return <div className="flex flex-col items-center justify-center gap-4 p-8">
    <Empty><EmptyHeader><EmptyMedia variant="icon"><ListMusic /></EmptyMedia><EmptyTitle>尚未播放</EmptyTitle></EmptyHeader></Empty>
    <div className="flex items-center gap-2">
      <DialogClose data-player-close render={<Button variant="outline" />}>关闭播放器</DialogClose>
      {mode === "normal" && <QueueLink onNavigate={onClose} />}
    </div>
  </div>;

  const coverBackdrop = coverVisible && cover && (playerType === "fullscreen" || playerBackgroundType === "blur");
  const paletteColor = palette ? `rgb(${palette.join(",")})` : undefined;
  const gradient = paletteColor && playerBackgroundType === "color"
    ? `linear-gradient(color-mix(in oklab, ${paletteColor} 16%, transparent), transparent)`
    : undefined;
  const presentation = {
    backgroundImage: gradient,
    "--player-grid": `minmax(0, ${appearance.coverShare}fr) minmax(0, ${100 - appearance.coverShare}fr)`,
  } as CSSProperties;
  const controlsIdle = appearance.autoHideControls && !compact && idle && !showComments && !playbackOpen && !lyricOpen && !error;
  const controlsClass = cn("motion-safe:transition-opacity motion-safe:duration-300",
    controlsIdle && "[@media(pointer:fine)]:opacity-0 hover:opacity-100 focus-within:opacity-100 has-[[data-popup-open]]:opacity-100");

  return (
    <div role="region" aria-label="正在播放" className="relative isolate flex flex-col bg-background text-foreground" style={presentation}
      onPointerMove={wakeControls} onPointerDown={wakeControls} onFocusCapture={wakeControls} onKeyDown={wakeControls}>
      {playerBackgroundType === "animation" && <AnimatedPlayerBackdrop palette={palette} playing={status === "playing"} getLowFrequencyLevel={getLowFrequencyLevel} />}
      {coverBackdrop && <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <img src={cover} referrerPolicy="no-referrer" alt="" className={cn("size-full object-cover", playerType !== "fullscreen" && "scale-110 opacity-20 blur-3xl")}
          style={playerType === "fullscreen" ? { opacity: appearance.fullscreenGradient / 100, maskImage: "linear-gradient(black, transparent 95%)" } : undefined} />
      </div>}
      <header data-player-controls className={cn("mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 py-2 sm:px-8 sm:py-3", controlsClass)}>
        <DialogClose data-player-close aria-label="关闭正在播放" render={<Button variant="ghost" />}><ChevronDown data-icon="inline-start" />收起</DialogClose>
        <p className="font-heading text-sm font-medium">正在播放</p>
        <div className="flex items-center gap-1">
          {commentsAvailable && !focus && <Button variant={showComments ? "secondary" : "ghost"} size="sm" aria-expanded={showComments} aria-controls={showComments ? commentsId : undefined}
            onClick={() => setCommentsOpen(!showComments)}><MessageCircle data-icon="inline-start" />{showComments ? "关闭评论" : "评论"}{appearance.showCommentCount && commentCount !== undefined ? ` (${commentCount})` : ""}</Button>}
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="更多播放选项" />}><Ellipsis /></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                {appearance.showPlaybackSettings && <DropdownMenuItem onClick={() => setPlaybackOpen(true)}><SlidersHorizontal />播放设置</DropdownMenuItem>}
                {appearance.showLyricSettings && <DropdownMenuItem onClick={() => setLyricOpen(true)}><AudioLines />歌词设置</DropdownMenuItem>}
                <DropdownMenuItem onClick={() => { setFocus(!focus); setCommentsOpen(false); }}><Focus />{focus ? "显示封面" : "专注歌词"}</DropdownMenuItem>
                {document.fullscreenEnabled && <DropdownMenuItem onClick={() => void toggleFullscreen()}>{fullscreen ? <Minimize /> : <Maximize />}{fullscreen ? "退出全屏" : "全屏"}</DropdownMenuItem>}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <Separator />
      {canSwipe && <ToggleGroup aria-label="正在播放内容" value={[mobilePage]} onValueChange={([page]) => {
        if (page === "track" || page === "lyrics") setMobilePage(page);
      }} variant="outline" className="mx-auto mt-3">
        <ToggleGroupItem value="track">歌曲信息</ToggleGroupItem>
        <ToggleGroupItem value="lyrics">歌词</ToggleGroupItem>
      </ToggleGroup>}
      <div className={cn("mx-auto grid w-full flex-1 content-center gap-4 px-4 py-4 sm:gap-6 sm:px-8 lg:items-start", canSwipe && "touch-pan-y touch-pinch-zoom",
        focus ? "max-w-3xl" : "max-w-6xl lg:grid-cols-[var(--player-grid)]")}
        onPointerDown={startSwipe} onPointerUp={finishSwipe} onPointerCancel={() => { swipeStart.current = undefined; }}
        onClickCapture={(event) => {
          if (swipeTime.current === 0 || performance.now() - swipeTime.current > 350 || event.detail === 0) return;
          event.preventDefault();
          event.stopPropagation();
          swipeTime.current = 0;
        }}>
        {showTrack && <section className="flex min-w-0 flex-col items-center gap-4 lg:gap-6" aria-label="歌曲信息">
          {coverVisible && playerType !== "fullscreen" && (
            <div className={cn("w-full max-w-56 lg:max-w-md", playerType === "record" && "rounded-2xl bg-foreground p-4 sm:p-8")}>
              <Artwork track={current} motion={dynamicCover && playerType === "cover"} className="size-full h-auto rounded-xl" />
            </div>
          )}
          <div className="flex w-full min-w-0 flex-col gap-1 text-center">
            <h1 className="wrap-anywhere font-heading text-2xl font-semibold tracking-tight sm:text-3xl">{current.title}</h1>
            <p className="wrap-anywhere text-sm text-muted-foreground">{artistNames(current)}{current.album?.name && ` · ${current.album.name}`}</p>
          </div>
          <div data-player-controls className={cn("flex flex-wrap justify-center gap-2 empty:hidden", controlsClass)}>
            {online && current.source !== "radio" && <SongLibraryActions track={current} showLike={appearance.showLike} showAddToPlaylist={appearance.showAddToPlaylist} />}
            {appearance.showDownload && <DownloadTracksButton tracks={[current]} compact />}
          </div>
        </section>}
        {showComments && <section id={commentsId} aria-label="歌曲评论" data-comment-layout={commentMode}
          className={cn("min-w-0", commentMode === "fullscreen" && "lg:col-span-2", commentMode === "right" && "lg:col-start-2")}>
          <PlayerScrollArea label="评论列表" className="h-[52dvh] lg:h-[65dvh]">
            <Suspense fallback={<div role="status" aria-label="正在加载评论" className="flex flex-col gap-3 p-3"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>}>
              <CommentPanel id={commentId} type={commentType} />
            </Suspense>
          </PlayerScrollArea>
        </section>}
        {showLyrics && <section className={cn("min-w-0", !focus && "lg:col-start-2")} aria-label="歌词">
          {lines.length ? <CurrentLyrics lines={lines} time={position * 1000 + offset} settings={settings} seek={seek} countDownShow={countDownShow} offset={offset} className={canSwipe ? "touch-pan-y touch-pinch-zoom" : undefined} />
            : lyrics.isPending ? <div className="flex flex-col gap-3 py-4" role="status" aria-label="正在加载歌词"><Skeleton className="h-6 w-4/5" /><Skeleton className="h-6 w-3/5" /><Skeleton className="h-6 w-4/5" /></div>
            : lyrics.isError ? <Alert variant="destructive" role="alert"><CircleAlert /><AlertDescription>歌词加载失败。<Button variant="outline" size="sm" onClick={() => { void lyrics.refetch(); }}>重试</Button></AlertDescription></Alert>
            : <Empty><EmptyHeader><EmptyMedia variant="icon"><AudioLines /></EmptyMedia><EmptyTitle>暂无歌词</EmptyTitle></EmptyHeader></Empty>}
        </section>}
      </div>
      <PlaybackSettings key={`${current.source}:${current.id}`} open={playbackOpen} onOpenChange={setPlaybackOpen} />
      <LyricOptions settings={settings} lines={lines} yrc={lyrics.data?.yrc ?? ""} ttml={lyrics.data?.ttml ?? ""} track={current} open={lyricOpen} onOpenChange={setLyricOpen} />
      <footer data-player-controls className={cn("sticky bottom-0 mt-auto bg-background", controlsClass)}>
        <Separator />
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-8">
          {error && <Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert>}
          <div className="grid items-center gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
            <div className="flex min-w-0 flex-col gap-2" aria-label="播放控制与进度">
              <Transport expanded />
              <Progress />
            </div>
            <div className="flex min-w-0 flex-wrap items-center justify-center gap-2">
              <QualitySelector />
              <Volume />
              {mode === "normal" && <QueueLink onNavigate={onClose} />}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
