import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from "react";
import { AudioLines, Clipboard, Download, Focus, ListMusic, Maximize, MessageCircle, Minimize, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { equalizerFrequencies, usePlayer } from "@/features/player/player-context";
import { SongLibraryActions } from "@/features/library/library-controls";
import { useFilteredLyrics, useTrackLyrics } from "./lyric-query";
import { exportLrc, type LyricLine } from "./lyrics";
import { DownloadTracksButton } from "./downloads";
import { saveFile } from "./file-download";
import { Progress, QualitySelector, QueueSheet, Transport, Volume } from "./player-controls";
import { Artwork } from "./track-display";
import { artistNames, formatTime } from "./track-text";
import { resolveStreamingArtwork } from "@/features/streaming/servers";
import { usePreferences } from "@/features/settings/preferences";
import { changeLyricPreference, lyricOffsetKey, useLyricPreferences, type LyricPreferences } from "./lyric-preferences";
import { CurrentLyrics } from "./current-lyrics";
import { LyricSettings } from "./lyric-settings";
import { lyricTextLines, useLyricClockOffset, useLyricText } from "./lyric-text";
import type { PlayerTrack } from "@/features/player/engine/player";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { AnimatedPlayerBackdrop, type CoverPalette } from "./player-appearance";
import { usePlayerAppearance } from "./player-appearance-preferences";

const CommentPanel = lazy(() => import("@/features/media/comments").then((module) => ({ default: module.CommentPanel })));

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
  if (!("AudioContext" in window)) return null;
  return <details className="rounded-lg border p-3">
    <summary className="cursor-pointer text-sm font-medium">均衡器</summary>
    <label className="mt-3 flex items-center justify-between gap-2 text-sm">启用均衡器 <Switch checked={equalizer.enabled} onCheckedChange={(enabled) => setEqualizer({ ...equalizer, enabled })} /></label>
    {equalizer.enabled && !equalizerActive && status === "playing" && <p className="mt-2 text-xs text-muted-foreground">当前音源以浏览器原生模式播放。</p>}
    <div className="mt-3 flex flex-wrap gap-1">
      {equalizerPresets.map(({ name, gains }) => <Button key={name} variant="outline" size="sm" disabled={!equalizer.enabled} onClick={() => setEqualizer({ enabled: true, gains })}>{name}</Button>)}
    </div>
    <div className="mt-3 grid grid-cols-2 gap-3">
      {equalizerFrequencies.map((frequency, index) => <div key={frequency} className="grid gap-1.5 text-xs text-muted-foreground">
        <div className="flex justify-between"><span>{frequency >= 1000 ? `${frequency / 1000} kHz` : `${frequency} Hz`}</span><span>{equalizer.gains[index]} dB</span></div>
        <Slider aria-label={`${frequency} Hz 增益`} value={[equalizer.gains[index]]} min={-12} max={12} step={0.5} disabled={!equalizer.enabled}
          onValueChange={(value) => {
            if (typeof value === "number") return;
            const gains = [...equalizer.gains];
            gains[index] = value[0];
            setEqualizer({ ...equalizer, gains });
          }} />
      </div>)}
    </div>
  </details>;
}

function PlaybackSettings() {
  const { rate, setRate, range, position, duration, setRange } = usePlayer();
  const [start, setStart] = useState<number>();
  const pointA = range?.start ?? start;
  return (
    <Dialog onOpenChange={(open) => { if (!open) setStart(undefined); }}>
      <DialogTrigger aria-label="播放设置" title="播放设置" render={<Button variant="ghost" size="icon" />}><SlidersHorizontal /></DialogTrigger>
      <DialogContent className="max-h-[86dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>播放设置</DialogTitle><DialogDescription>调整播放速度，或连续播放选定的片段。</DialogDescription></DialogHeader>
        <div className="flex items-center justify-between py-2">
          <span className="text-sm">播放速度</span>
          <Select value={String(rate)} items={speeds} onValueChange={(value) => { if (value) setRate(Number(value)); }}>
            <SelectTrigger aria-label="播放速度"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>{speeds.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
          </Select>
        </div>
        <label className="flex items-center justify-between gap-3 pb-2 text-sm">
          自定义倍速
          <Input type="number" className="w-24" min={0.25} max={4} step={0.05} key={rate} defaultValue={rate} onBlur={(event) => {
            const next = event.currentTarget.valueAsNumber;
            if (Number.isFinite(next)) setRate(Math.min(4, Math.max(0.25, next)));
          }} />
        </label>
        <div className="space-y-3 border-t pt-4">
          <div className="flex justify-between text-sm">
            <span className="font-medium">A–B 循环</span>
            <span className="tabular-nums text-muted-foreground">{pointA === undefined ? "—" : formatTime(pointA)} → {range ? formatTime(range.end) : "—"}</span>
          </div>
          <Progress allowSnap={false} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!duration || position >= duration} onClick={() => { setRange(undefined); setStart(position); }}>设定 A 点</Button>
            <Button variant="outline" disabled={pointA === undefined || position <= pointA || position - pointA < 0.25} onClick={() => { if (pointA !== undefined) setRange({ start: pointA, end: position }); }}>设定 B 点</Button>
            <Button variant="ghost" disabled={pointA === undefined} onClick={() => { setRange(undefined); setStart(undefined); }}>清除</Button>
          </div>
        </div>
        <div className="md:hidden"><Volume /></div>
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
  const [selection, setSelection] = useState<Set<number>>(() => new Set());
  const [feedback, setFeedback] = useState("");
  const [credit, setCredit] = useState(true);
  const transform = useLyricText(settings.traditional, settings.punctuation);

  async function copy() {
    const text = lines.flatMap((line, index) => selection.has(index)
      ? [lyricTextLines(line, settings).map(transform).join("\n")] : []).join("\n\n");
    try {
      await navigator.clipboard.writeText(credit ? `${text}\n\n——《${track.title}》 · ${artistNames(track)}` : text);
      setFeedback("已复制歌词");
    } catch {
      setFeedback("浏览器未允许访问剪贴板");
    }
  }

  return <Dialog onOpenChange={(open) => { if (open) { setSelection(new Set()); setFeedback(""); } }}>
    <DialogTrigger disabled={!lines.length} render={<Button variant="outline" />}><Clipboard />复制歌词</DialogTrigger>
    <DialogContent>
      <DialogHeader><DialogTitle>复制歌词</DialogTitle><DialogDescription>选择要复制的歌词行。</DialogDescription></DialogHeader>
      <div className="grid max-h-[42dvh] gap-1 overflow-y-auto">
        {lines.map((line, index) => <label key={`${line.start}:${index}`} className="flex cursor-pointer items-start gap-2 rounded p-2 text-sm hover:bg-muted">
          <input type="checkbox" className="mt-1 accent-primary" checked={selection.has(index)} onChange={(event) => {
            const next = new Set(selection);
            if (event.target.checked) next.add(index);
            else next.delete(index);
            setSelection(next);
          }} />
          <span className="whitespace-pre-line">{lyricTextLines(line, settings).map(transform).join("\n")}</span>
        </label>)}
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" checked={credit} onChange={(event) => setCredit(event.target.checked)} />附上歌曲和歌手</label>
      <div className="flex justify-end gap-2 border-t pt-3">
        <Button variant="outline" onClick={() => setSelection(selection.size === lines.length ? new Set() : new Set(lines.map((_, index) => index)))}>{selection.size === lines.length ? "取消全选" : "全选"}</Button>
        <Button disabled={!selection.size} onClick={() => { void copy(); }}>复制（{selection.size}）</Button>
      </div>
      {feedback && <p role="status" className="text-sm text-muted-foreground">{feedback}</p>}
    </DialogContent>
  </Dialog>;
}

function LyricOptions({ settings, lines, yrc, ttml, track }: {
  settings: LyricPreferences;
  lines: readonly LyricLine[];
  yrc: string;
  ttml: string;
  track: PlayerTrack;
}) {
  const key = lyricOffsetKey(track);
  const offset = settings.offsets[key] ?? 0;
  const transform = useLyricText(settings.traditional, settings.punctuation);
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

  return <Dialog>
    <DialogTrigger aria-label="歌词设置" title="歌词设置" render={<Button variant="ghost" size="icon" />}><AudioLines /></DialogTrigger>
    <DialogContent className="max-h-[86dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>歌词设置</DialogTitle><DialogDescription>同步方式、翻译和显示样式。</DialogDescription></DialogHeader>
      <div className="grid gap-4">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span>本首歌词偏移</span>
          <div className="flex items-center gap-2">
            <Button size="icon-sm" variant="outline" aria-label="歌词延后 500 毫秒" onClick={() => setOffset(offset - 500)}>−</Button>
            <Button size="sm" variant="ghost" title="重置偏移" onClick={() => setOffset(0)} className="tabular-nums">{offset} ms</Button>
            <Button size="icon-sm" variant="outline" aria-label="歌词提前 500 毫秒" onClick={() => setOffset(offset + 500)}>+</Button>
          </div>
        </div>
        <LyricSettings compact />
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <CopyLyrics key={key} track={track} lines={lines} settings={settings} />
          <Button variant="outline" disabled={!lines.length} onClick={() => exportLyrics("lrc")}><Download />LRC</Button>
          {yrc && <Button variant="outline" onClick={() => exportLyrics("yrc")}><Download />YRC</Button>}
          {ttml && <Button variant="outline" onClick={() => exportLyrics("ttml")}><Download />TTML</Button>}
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}

export function NowPlaying() {
  const { current, mode, position, seek, error, outputLatency, status } = usePlayer();
  const { countDownShow, playerType, playerBackgroundType, playerFollowCoverColor, dynamicCover } = usePreferences();
  const lyrics = useTrackLyrics(current);
  const settings = useLyricPreferences();
  const [panel, setPanel] = useState<"lyrics" | "comments">("lyrics");
  const [focus, setFocus] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [coverTheme, setCoverTheme] = useState<{ cover: string; palette: CoverPalette }>();
  const { coverShare, fullscreenGradient } = usePlayerAppearance();
  const screen = useRef<HTMLDivElement>(null);
  const cover = current?.source === "streaming" ? resolveStreamingArtwork(current) : current?.cover;
  const lines = useFilteredLyrics(lyrics);
  const offset = useLyricClockOffset(current, outputLatency);
  const online = !current?.source || current.source === "netease" || current.source === "radio";

  useEffect(() => {
    function onFullscreenChange() {
      setFullscreen(document.fullscreenElement === screen.current);
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!cover || !playerFollowCoverColor) return;
    let cancelled = false;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      if (cancelled) return;
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      context.drawImage(image, 0, 0, 1, 1);
      const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
      setCoverTheme({ cover, palette: [red, green, blue] });
    };
    image.src = cover;
    return () => { cancelled = true; };
  }, [cover, playerFollowCoverColor]);

  if (!current) return <p className="p-8 text-muted-foreground">尚未播放</p>;

  const palette = playerFollowCoverColor && coverTheme?.cover === cover ? coverTheme?.palette : undefined;
  const coverBackdrop = cover && (playerType === "fullscreen" || playerBackgroundType === "blur");
  const paletteColor = palette ? `rgb(${palette.join(",")})` : undefined;
  const gradient = paletteColor && playerBackgroundType === "color"
    ? `linear-gradient(color-mix(in oklab, ${paletteColor} 16%, transparent), transparent)`
    : undefined;
  const presentation = {
    backgroundImage: gradient,
    "--primary": paletteColor ? `color-mix(in oklab, var(--foreground) 72%, ${paletteColor})` : undefined,
    "--primary-foreground": paletteColor ? "var(--background)" : undefined,
    "--player-grid": `minmax(0, ${coverShare}fr) minmax(0, ${100 - coverShare}fr)`,
  } as CSSProperties;

  return (
    <div ref={screen} className="relative isolate flex min-h-full flex-col bg-background text-foreground" style={presentation}>
      {playerBackgroundType === "animation" && <AnimatedPlayerBackdrop palette={palette} playing={status === "playing"} />}
      {coverBackdrop && <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <img src={cover} referrerPolicy="no-referrer" alt="" className={`size-full object-cover ${playerType === "fullscreen" ? "" : "scale-110 opacity-20 blur-3xl"}`}
          style={playerType === "fullscreen" ? { opacity: fullscreenGradient / 100, maskImage: "linear-gradient(black, transparent 95%)" } : undefined} />
      </div>}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-5 pr-14 sm:px-10 sm:pr-16">
        <p className="text-sm font-semibold tracking-tight">正在播放</p>
        <div className="flex gap-1">
          {document.fullscreenEnabled && <Button variant="ghost" size="icon" aria-label={fullscreen ? "退出全屏" : "全屏"} title={fullscreen ? "退出全屏" : "全屏"} onClick={() => { if (fullscreen) void document.exitFullscreen(); else void screen.current?.requestFullscreen().catch(() => undefined); }}>{fullscreen ? <Minimize /> : <Maximize />}</Button>}
          <Button variant="ghost" size="icon" aria-label="专注歌词" title="专注歌词" aria-pressed={focus} onClick={() => { setFocus(!focus); setPanel("lyrics"); }}><Focus /></Button>
        </div>
      </header>
      <div className={`mx-auto grid w-full max-w-6xl flex-1 content-center gap-8 px-5 py-4 sm:px-10 lg:items-center lg:gap-16 ${focus ? "max-w-3xl" : "lg:grid-cols-[var(--player-grid)]"}`}>
        <div className={focus ? "sr-only" : "mx-auto flex w-full max-w-md flex-col gap-4 lg:gap-6"}>
          {playerType !== "fullscreen" && <div className={`mx-auto w-full max-w-44 sm:max-w-60 lg:max-w-none ${playerType === "record" ? "rounded-full bg-neutral-900 p-7 lg:p-11" : ""}`}>
            <Artwork track={current} motion={dynamicCover && playerType === "cover" && !focus} className={`w-full border lg:shadow-xl ${playerType === "record" ? "rounded-full!" : "rounded-2xl lg:rounded-3xl"}`} />
          </div>}
          <div className="text-center lg:text-left">
            <h1 className="text-2xl font-semibold tracking-tight text-balance lg:text-4xl">{current.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground lg:text-base">{artistNames(current)}</p>
            {current.album?.name && <p className="mt-1 text-xs text-muted-foreground">{current.album.name}</p>}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
            {online && current.source !== "radio" && <SongLibraryActions track={current} />}
            <DownloadTracksButton tracks={[current]} compact />
          </div>
        </div>
        <section className="min-w-0">
          <div className="mb-4 flex items-center gap-1 border-b pb-2">
            <Button variant={panel === "lyrics" ? "secondary" : "ghost"} aria-pressed={panel === "lyrics"} onClick={() => setPanel("lyrics")}><ListMusic />歌词</Button>
            {online && <Button variant={panel === "comments" ? "secondary" : "ghost"} aria-pressed={panel === "comments"} onClick={() => setPanel("comments")}><MessageCircle />评论</Button>}
            <div className="ml-auto"><LyricOptions settings={settings} lines={lines} yrc={lyrics.data?.yrc ?? ""} ttml={lyrics.data?.ttml ?? ""} track={current} /></div>
          </div>
          {panel === "comments" && online ? <div className="max-h-[45dvh] overflow-y-auto lg:max-h-[65dvh]"><Suspense fallback={<p role="status" className="p-3 text-sm text-muted-foreground">正在加载评论…</p>}><CommentPanel key={current.id} id={current.commentId ?? current.id} type={current.commentType === 4 ? 4 : 0} /></Suspense></div>
            : lines.length ? <CurrentLyrics lines={lines} time={position * 1000 + offset} settings={settings} seek={seek} countDownShow={countDownShow} offset={offset} />
            : <div className="grid min-h-36 place-items-center p-4 text-center text-sm text-muted-foreground" role="status">
              {lyrics.isPending ? "正在加载歌词…" : lyrics.isError ? <div className="space-y-2"><p>歌词加载失败</p><Button variant="outline" onClick={() => { void lyrics.refetch(); }}>重试</Button></div> : "暂无歌词"}
            </div>}
        </section>
      </div>
      <footer className="sticky bottom-0 mt-4 border-t bg-background/95 px-4 py-3 backdrop-blur sm:p-4">
        {error && <p role="alert" className="mx-auto mb-2 max-w-6xl text-center text-sm text-destructive">{error}</p>}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 sm:flex-nowrap">
          <div className="order-last w-full sm:order-first sm:w-auto sm:flex-1"><Progress /></div>
          <Transport expanded />
          <div className="flex items-center justify-end gap-1 sm:flex-1">
            <div className="hidden md:block"><Volume /></div>
            <QualitySelector />
            <PlaybackSettings key={`${current.source}:${current.id}`} />
            {mode === "normal" && <QueueSheet />}
          </div>
        </div>
      </footer>
    </div>
  );
}
