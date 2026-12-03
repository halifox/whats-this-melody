import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, ThumbsDown, LogOut, RefreshCw, Volume2, VolumeX } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { effectiveNeteaseQuality, isAiEnhancedQuality } from "@/lib/netease-quality";
import { neteaseAxios as axios } from "@/lib/browser-http";
import { usePersonalFm } from "@/features/media/personal-fm-context";
import { usePlayer } from "@/features/player/player-context";
import { songLevels, updatePreferences, usePreferences, type SongLevel } from "@/features/settings/preferences";
import { formatTime } from "./track-text";
import { findLyricIndex } from "./lyrics";
import { useLyricPreferences } from "./lyric-preferences";
import { useLyricClockOffset, useLyricText } from "./lyric-text";
import { useFilteredLyrics, useTrackLyrics } from "./lyric-query";

function FmTransportActions({ expanded }: { expanded: boolean }) {
  const { exitFm } = usePlayer();
  const { trash, refresh, busy } = usePersonalFm();
  return <>
    <Button variant="ghost" size="icon" disabled={busy} aria-label="移出私人 FM" title="移出私人 FM" onClick={trash}><ThumbsDown /></Button>
    {expanded && <Button variant="ghost" size="icon" disabled={busy} aria-label="换一批" title="换一批" onClick={refresh}><RefreshCw /></Button>}
    <Button variant="ghost" size="icon" aria-label="退出私人 FM" title="退出私人 FM" onClick={() => { void exitFm(); }}><LogOut /></Button>
  </>;
}

function FmTransportError() {
  const { error } = usePersonalFm();
  return error && <Alert variant="destructive" role="alert" className="absolute bottom-full left-1/2 mb-2 w-64 max-w-[90vw] -translate-x-1/2"><CircleAlert /><AlertDescription>{error.message}</AlertDescription></Alert>;
}

export function Transport({ className = "", expanded = false }: { className?: string; expanded?: boolean }) {
  const { current, status, mode, toggle, next, previous, shuffle, setShuffle, repeat, setRepeat } = usePlayer();
  const playing = status === "playing";
  const showQueueModes = mode === "normal" && current?.commentType !== 4;
  const responsive = expanded ? "inline-flex" : "hidden";
  const repeatLabel = { off: "顺序播放", all: "列表循环", one: "单曲循环" }[repeat];
  return (
    <div className={cn("relative flex items-center justify-center gap-1", className)} aria-label="播放控制">
      {mode === "fm" && <><FmTransportActions expanded={expanded} /><FmTransportError /></>}
      {showQueueModes && <Button size="icon" variant={shuffle ? "secondary" : "ghost"} className={responsive} aria-label="随机播放" aria-pressed={shuffle} title="随机播放" onClick={() => setShuffle(!shuffle)}><Shuffle /></Button>}
      {mode === "normal" && <Button size="icon" variant="ghost" disabled={!current} aria-label="上一首" title="上一首" onClick={() => { void previous(); }}><SkipBack /></Button>}
      <Button size={expanded ? "icon-lg" : "icon"} disabled={!current || status === "loading"} aria-label={playing ? "暂停" : "播放"} title={playing ? "暂停" : "播放"} onClick={() => { void toggle(); }}>
        {status === "loading" ? <Spinner /> : playing ? <Pause /> : <Play />}
      </Button>
      <Button size="icon" variant="ghost" disabled={!current} aria-label="下一首" title="下一首" onClick={() => { void next(); }}><SkipForward /></Button>
      {showQueueModes && <Button size="icon" variant={repeat === "off" ? "ghost" : "secondary"} className={responsive} aria-label={repeatLabel} title={repeatLabel} onClick={() => setRepeat(repeat === "off" ? "all" : repeat === "all" ? "one" : "off")}>
        {repeat === "one" ? <Repeat1 /> : <Repeat />}
      </Button>}
    </div>
  );
}

function ControlSlider({ label, value, max, step, disabled, onChange, onCommit, format }: {
  label: string;
  value: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
  format?: Intl.NumberFormatOptions;
}) {
  const id = useId();
  return <>
    <span id={id} className="sr-only">{label}</span>
    <Slider className="[&>[data-orientation=horizontal]]:h-5" aria-labelledby={id} min={0} max={max} step={step} value={[value]} disabled={disabled}
      format={format} locale="zh-CN"
      onValueChange={(next) => onChange(typeof next === "number" ? next : next[0])}
      onValueCommitted={(next) => onCommit?.(typeof next === "number" ? next : next[0])} />
  </>;
}

export function Progress({ className = "", allowSnap = true }: { className?: string; allowSnap?: boolean }) {
  const { current, position, duration, seek, range, outputLatency } = usePlayer();
  const { timeFormat, progressTooltipShow, progressLyricShow, progressAdjustLyric: snap } = usePreferences();
  const lyricSettings = useLyricPreferences();
  const lyrics = useTrackLyrics(current, progressTooltipShow && progressLyricShow || allowSnap && snap);
  const [preview, setPreview] = useState<{ fraction: number; anchorOffset: number }>();
  const [draft, setDraft] = useState<number>();
  const time = Math.min(draft ?? position, duration);
  const remaining = `-${formatTime(duration - time)}`;
  const lyricLines = useFilteredLyrics(lyrics);
  const transform = useLyricText(lyricSettings);
  const offset = useLyricClockOffset(current, outputLatency);
  const previewTime = preview ? duration * preview.fraction : undefined;
  const previewLine = previewTime === undefined ? undefined : lyricLines[findLyricIndex(lyricLines, previewTime * 1000 + offset)];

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
    <div className={cn("flex min-w-0 items-center gap-2 text-xs tabular-nums text-muted-foreground", className)}>
      <span>{timeFormat === "remaining-total" ? remaining : formatTime(time)}</span>
      <Tooltip open={progressTooltipShow && !!duration && !!preview} onOpenChange={(open, details) => {
        if (!open && details.reason === "escape-key") setPreview(undefined);
      }}>
        <TooltipTrigger render={<div />} closeOnClick={false} className="relative flex min-w-0 flex-1 items-center"
          onPointerMove={(event) => {
            if (!progressTooltipShow || !duration || event.pointerType === "touch") return;
            const { left, width } = event.currentTarget.getBoundingClientRect();
            if (!width) return;
            const x = Math.min(width, Math.max(0, event.clientX - left));
            setPreview({ fraction: x / width, anchorOffset: x - width / 2 });
          }}
          onPointerLeave={() => setPreview(undefined)}>
          <ControlSlider label="播放进度" value={time} max={duration || 1} step={0.01} disabled={!duration} format={{ style: "unit", unit: "second", maximumFractionDigits: 0 }} onChange={setDraft} onCommit={commit} />
          {range && duration > 0 && <span className="pointer-events-none absolute h-1 rounded-full bg-primary/35" style={{ left: `${range.start / duration * 100}%`, width: `${(range.end - range.start) / duration * 100}%` }} />}
        </TooltipTrigger>
        <TooltipContent role="tooltip" className="pointer-events-none" alignOffset={preview?.anchorOffset}>
          <span className="max-w-[min(30vw,12rem)] truncate">
            {previewTime === undefined ? null : formatTime(previewTime)}{progressLyricShow && previewLine?.text && ` · ${transform(previewLine.text)}`}
          </span>
        </TooltipContent>
      </Tooltip>
      <span>{timeFormat === "current-remaining" ? remaining : formatTime(duration)}</span>
    </div>
  );
}

export function Volume({ className }: { className?: string }) {
  const { volume, muted, setVolume, setMuted } = usePlayer();
  return (
    <div className={cn("flex w-26 items-center gap-1", className)}>
      <Button size="icon" variant="ghost" aria-label={muted ? "取消静音" : "静音"} title={muted ? "取消静音" : "静音"} onClick={() => setMuted(!muted)}>
        {muted || volume === 0 ? <VolumeX /> : <Volume2 />}
      </Button>
      <div className="min-w-0 flex-1"><ControlSlider label="音量" value={muted ? 0 : volume} max={1} step={0.01}
        format={{ style: "percent" }}
        onChange={(value) => { setVolume(value); if (muted) setMuted(false); }} /></div>
    </div>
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
      <SelectTrigger
        className="min-w-0 min-h-7 py-1 data-[size=sm]:h-auto"
        size="sm"
        aria-label="播放音质"
        title="播放音质"
      >
        <SelectValue className="min-w-0 whitespace-normal wrap-break-word" />
      </SelectTrigger>
      <SelectContent align="end" className="w-max max-w-(--available-width)" alignItemWithTrigger={false}>
        <SelectGroup>{choices.map(({ value, label }) => {
          const size = quality.data?.data?.[qualityKeys[value]]?.size;
          return (
            <SelectItem
              key={value}
              value={value}
              label={label}
              className="[&>span:first-child]:min-w-0 [&>span:first-child]:shrink"
            >
              <span className="min-w-0 whitespace-normal wrap-break-word">{label}</span>
              {size ? <span className="ml-auto shrink-0 pl-1 text-xs text-muted-foreground tabular-nums">{(size / 1048576).toFixed(1)} MB</span> : null}
            </SelectItem>
          );
        })}</SelectGroup>
      </SelectContent>
    </Select>
  );
}
