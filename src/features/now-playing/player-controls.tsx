import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ListMusic, LoaderCircle, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, ThumbsDown, LogOut, RefreshCw, Volume2, VolumeX, X } from "lucide-react";
import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { effectiveNeteaseQuality, isAiEnhancedQuality } from "@/lib/netease-quality";
import { neteaseAxios as axios } from "@/lib/browser-http";
import { usePersonalFm } from "@/features/media/personal-fm-context";
import { usePlayer } from "@/features/player/player-context";
import { songLevels, updatePreferences, usePreferences, type SongLevel } from "@/features/settings/preferences";
import { Artwork } from "./track-display";
import { artistNames, formatTime } from "./track-text";
import { findLyricIndex } from "./lyrics";
import { useLyricPreferences } from "./lyric-preferences";
import { useLyricClockOffset, useLyricText } from "./lyric-text";
import { useFilteredLyrics, useTrackLyrics } from "./lyric-query";

function FmTransportActions({ expanded }: { expanded: boolean }) {
  const { exitFm } = usePlayer();
  const { trash, refresh, busy, error } = usePersonalFm();
  return <>
    <Button variant="ghost" size="icon" disabled={busy} aria-label="移出私人 FM" title={error?.message ?? "移出私人 FM"} onClick={trash}><ThumbsDown /></Button>
    {expanded && <Button variant="ghost" size="icon" disabled={busy} aria-label="换一批" title="换一批" onClick={refresh}><RefreshCw /></Button>}
    <Button variant="ghost" size="icon" aria-label="退出私人 FM" title="退出私人 FM" onClick={() => { void exitFm(); }}><LogOut /></Button>
  </>;
}

export function Transport({ className = "", expanded = false }: { className?: string; expanded?: boolean }) {
  const { current, status, mode, toggle, next, previous, shuffle, setShuffle, repeat, setRepeat } = usePlayer();
  const playing = status === "playing";
  const showQueueModes = mode === "normal" && current?.commentType !== 4;
  const responsive = expanded ? "inline-flex" : "hidden sm:inline-flex";
  const repeatLabel = { off: "顺序播放", all: "列表循环", one: "单曲循环" }[repeat];
  return (
    <div className={`flex items-center justify-center gap-1.5 sm:gap-2 ${className}`} aria-label="播放控制">
      {mode === "fm" && <FmTransportActions expanded={expanded} />}
      {showQueueModes && <Button size="icon" variant="ghost" className={`${responsive} ${shuffle ? "text-primary" : "text-muted-foreground"}`} aria-label="随机播放" aria-pressed={shuffle} title="随机播放" onClick={() => setShuffle(!shuffle)}><Shuffle /></Button>}
      {mode === "normal" && <Button size="icon" variant="ghost" className={responsive} disabled={!current} aria-label="上一首" title="上一首" onClick={() => { void previous(); }}><SkipBack className="fill-current" /></Button>}
      <Button size="icon-lg" className="size-10 rounded-full" disabled={!current || status === "loading"} aria-label={playing ? "暂停" : "播放"} title={playing ? "暂停" : "播放"} onClick={() => { void toggle(); }}>
        {status === "loading" ? <LoaderCircle className="animate-spin" /> : playing ? <Pause className="fill-current" /> : <Play className="fill-current translate-x-px" />}
      </Button>
      <Button size="icon" variant="ghost" disabled={!current} aria-label="下一首" title="下一首" onClick={() => { void next(); }}><SkipForward className="fill-current" /></Button>
      {showQueueModes && <Button size="icon" variant="ghost" className={`${responsive} ${repeat === "off" ? "text-muted-foreground" : "text-primary"}`} aria-label={repeatLabel} title={repeatLabel} onClick={() => setRepeat(repeat === "off" ? "all" : repeat === "all" ? "one" : "off")}>
        {repeat === "one" ? <Repeat1 /> : <Repeat />}
      </Button>}
    </div>
  );
}

function ControlSlider({ label, value, max, step, disabled, onChange, onCommit, valueText }: {
  label: string;
  value: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
  valueText: (value: number) => string;
}) {
  return <SliderPrimitive.Root className="w-full" min={0} max={max} step={step} value={value} disabled={disabled}
    thumbAlignment="edge" onValueChange={onChange} onValueCommitted={onCommit}>
    <SliderPrimitive.Control className="flex h-5 w-full touch-none items-center select-none data-disabled:opacity-50">
      <SliderPrimitive.Track className="relative h-1 w-full overflow-hidden rounded-full bg-muted">
        <SliderPrimitive.Indicator className="h-full bg-primary" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="relative block size-3 rounded-full border border-ring bg-background ring-ring/50 after:absolute after:-inset-2 hover:ring-3 focus-visible:ring-3 focus-visible:outline-hidden"
        getAriaLabel={() => label} getAriaValueText={(_, numeric) => valueText(numeric)} />
    </SliderPrimitive.Control>
  </SliderPrimitive.Root>;
}

export function Progress({ className = "", allowSnap = true }: { className?: string; allowSnap?: boolean }) {
  const { current, position, duration, seek, range, outputLatency } = usePlayer();
  const { timeFormat, progressTooltipShow, progressLyricShow, progressAdjustLyric: snap } = usePreferences();
  const { traditional, punctuation } = useLyricPreferences();
  const lyrics = useTrackLyrics(current, progressTooltipShow && progressLyricShow || allowSnap && snap);
  const [preview, setPreview] = useState<number>();
  const [draft, setDraft] = useState<number>();
  const time = Math.min(draft ?? position, duration);
  const remaining = `-${formatTime(duration - time)}`;
  const lyricLines = useFilteredLyrics(lyrics);
  const transform = useLyricText(traditional, punctuation);
  const offset = useLyricClockOffset(current, outputLatency);
  const previewLine = preview === undefined ? undefined : lyricLines[findLyricIndex(lyricLines, duration * preview * 1000 + offset)];

  function commit(value: number) {
    setDraft(undefined);
    const time = value * 1000 + offset;
    const index = findLyricIndex(lyricLines, time);
    const current = lyricLines[index];
    const next = lyricLines[index + 1];
    if (allowSnap && snap) {
      const target = next && next.start - time <= 2500 ? next : current && time - current.start <= 10_000 ? current : undefined;
      if (target) {
        seek(Math.max(0, (target.start - offset) / 1000));
        return;
      }
    }
    seek(value);
  }

  return (
    <div className={`flex min-w-0 items-center gap-2 text-[11px] tabular-nums text-muted-foreground ${className}`}>
      <span>{timeFormat === "remaining-total" ? remaining : formatTime(time)}</span>
      <div className="relative flex min-w-0 flex-1 items-center"
        onPointerMove={(event) => {
          if (!progressTooltipShow || !duration || event.pointerType === "touch") return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (bounds.width) setPreview(Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)));
        }}
        onPointerLeave={() => setPreview(undefined)}>
        <ControlSlider label="播放进度" value={time} max={duration || 1} step={0.01} disabled={!duration} valueText={formatTime} onChange={setDraft} onCommit={commit} />
        {progressTooltipShow && preview !== undefined && <span className="pointer-events-none absolute bottom-full z-20 mb-1 max-w-[min(30vw,12rem)] -translate-x-1/2 truncate rounded-md border bg-popover px-2 py-1 text-center text-xs text-popover-foreground shadow-sm" style={{ left: `${preview * 100}%` }}>
          {formatTime(preview * duration)}{progressLyricShow && previewLine?.text && ` · ${transform(previewLine.text)}`}
        </span>}
        {range && duration > 0 && <span className="pointer-events-none absolute h-1 rounded-full bg-primary/35" style={{ left: `${range.start / duration * 100}%`, width: `${(range.end - range.start) / duration * 100}%` }} />}
      </div>
      <span>{timeFormat === "current-remaining" ? remaining : formatTime(duration)}</span>
    </div>
  );
}

export function Volume() {
  const { volume, muted, setVolume, setMuted } = usePlayer();
  return (
    <div className="flex items-center gap-2">
      <Button size="icon" variant="ghost" aria-label={muted ? "取消静音" : "静音"} title={muted ? "取消静音" : "静音"} onClick={() => setMuted(!muted)}>
        {muted || volume === 0 ? <VolumeX /> : <Volume2 />}
      </Button>
      <div className="w-16"><ControlSlider label="音量" value={muted ? 0 : volume} max={1} step={0.01}
        valueText={(value) => `${Math.round(value * 100)}%`}
        onChange={(value) => { setVolume(value); if (muted) setMuted(false); }} /></div>
    </div>
  );
}

export function QueueSheet() {
  const { queue, index, playAt, removeAt, clearQueue, move } = usePlayer();
  const { showPlaylistCount } = usePreferences();
  return (
    <Sheet>
      <SheetTrigger data-queue-open aria-label="播放队列" title="播放队列" render={<Button variant="ghost" size="icon" className="relative" />}><ListMusic />
        {showPlaylistCount && queue.length > 0 && <span aria-hidden="true" className="absolute -right-1 -top-1 rounded-full bg-muted px-1 text-[9px] tabular-nums">{queue.length > 99 ? "99+" : queue.length}</span>}
      </SheetTrigger>
      <SheetContent className="w-[min(94vw,420px)] sm:max-w-none">
        <SheetHeader className="pr-12">
          <SheetTitle className="text-xl tracking-tight">播放队列</SheetTitle>
          <SheetDescription>{queue.length} 首歌曲</SheetDescription>
        </SheetHeader>
        <div className="flex items-center justify-end px-4">
          <Button variant="outline" disabled={!queue.length} onClick={clearQueue}>清空队列</Button>
        </div>
        {queue.length ? <ol className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {queue.map((track, itemIndex) => <li key={`${track.source ?? ""}:${track.id}:${itemIndex}`} className={`group flex min-w-0 items-center gap-1 rounded-lg pr-1 hover:bg-muted ${itemIndex === index ? "bg-primary/10" : ""}`}>
            <button type="button" className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left focus-visible:outline-primary" aria-current={itemIndex === index ? "true" : undefined} onClick={() => { void playAt(itemIndex); }}>
              <Artwork track={track} className="w-10" />
              <span className="min-w-0">
                <span className={`block truncate font-medium ${itemIndex === index ? "text-primary" : ""}`}>{track.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{artistNames(track)}</span>
              </span>
            </button>
            <Button size="icon-sm" variant="ghost" disabled={itemIndex === 0} aria-label={`上移 ${track.title}`} onClick={() => move(itemIndex, itemIndex - 1)}><ArrowUp /></Button>
            <Button size="icon-sm" variant="ghost" disabled={itemIndex === queue.length - 1} aria-label={`下移 ${track.title}`} onClick={() => move(itemIndex, itemIndex + 1)}><ArrowDown /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={`移除 ${track.title}`} onClick={() => { void removeAt(itemIndex); }}><X /></Button>
          </li>)}
        </ol> : <p className="px-4 text-sm text-muted-foreground">队列为空</p>}
      </SheetContent>
    </Sheet>
  );
}

const qualityKeys: Record<SongLevel, string> = {
  standard: "l", higher: "m", exhigh: "h", lossless: "sq",
  hires: "hr", jyeffect: "je", jymaster: "jm", sky: "sk",
  vivid: "vivid", dolby: "db",
};

export function QualitySelector() {
  const { current, reload } = usePlayer();
  const { songLevel, showPlayerQuality, disableAiAudio } = usePreferences();
  const [open, setOpen] = useState(false);
  const supported = !!current && (!current.source || current.source === "netease") && current.commentType !== 4 && !current.url;
  const quality = useQuery({
    queryKey: ["song-available-quality", current?.id],
    queryFn: ({ signal }) => axios.get<{ data?: Record<string, { size?: number }> }>(
      "/song/music/detail",
      { params: { id: current?.id }, signal },
    ).then(({ data }) => data),
    enabled: open && supported && showPlayerQuality,
    retry: false,
    staleTime: 10 * 60 * 1000,
  });
  if (!supported || !showPlayerQuality) return null;
  const available = songLevels.filter(({ value }) => quality.data?.data?.[qualityKeys[value]]);
  const supportedChoices = available.length > 0 ? available : songLevels;
  const choices = disableAiAudio ? supportedChoices.filter(({ value }) => !isAiEnhancedQuality(value)) : supportedChoices;
  const configuredQuality = effectiveNeteaseQuality(songLevel, disableAiAudio);
  return (
    <Select value={configuredQuality} items={songLevels} open={open} onOpenChange={setOpen} onValueChange={(level: SongLevel | null) => {
      if (!level || level === configuredQuality) return;
      updatePreferences({ songLevel: level });
      void reload();
    }}>
      <SelectTrigger className="max-w-28" size="sm" aria-label="播放音质" title="播放音质"><SelectValue className="truncate" /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>{choices.map(({ value, label }) => {
          const size = quality.data?.data?.[qualityKeys[value]]?.size;
          return <SelectItem key={value} value={value} label={label}>{label}{size ? <span className="ml-auto text-xs text-muted-foreground">{(size / 1048576).toFixed(1)} MB</span> : null}</SelectItem>;
        })}</SelectGroup>
      </SelectContent>
    </Select>
  );
}
