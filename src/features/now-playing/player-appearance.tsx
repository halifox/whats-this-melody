import { useEffect, useId, useRef } from "react";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { CoverPalette } from "@/features/cover-motion/cover-palette";
import { usePreferences } from "@/features/settings/preferences";
import { changePlayerAppearance, usePlayerAppearance } from "./player-appearance-preferences";


const defaultPalette: CoverPalette = [104, 92, 216];

const fields = [
  { name: "flowSpeed", label: "流动速度", min: 1, max: 10, step: 1 },
  { name: "framesPerSecond", label: "帧率上限", min: 10, max: 60, step: 5 },
  { name: "renderScale", label: "渲染比例 (%)", min: 20, max: 100, step: 5 },
] as const;

const coverShare = { name: "coverShare", label: "封面区域宽度 (%)", min: 30, max: 65, step: 1 } as const;
const fullscreenGradient = { name: "fullscreenGradient", label: "全屏封面渐变强度 (%)", min: 0, max: 100, step: 5 } as const;

const playerControls = [
  { name: "autoHideControls", label: "播放器元素自动隐藏" },
  { name: "showLike", label: "显示喜欢" },
  { name: "showAddToPlaylist", label: "显示添加到歌单" },
  { name: "showDownload", label: "显示下载" },
  { name: "showComments", label: "显示评论" },
  { name: "showCommentCount", label: "显示评论数" },
  { name: "showPlaybackSettings", label: "显示播放设置" },
  { name: "showCopyLyrics", label: "显示复制歌词" },
  { name: "showLyricOffset", label: "显示歌词偏移" },
  { name: "showLyricSettings", label: "显示歌词设置" },
] as const;

const backdropControls = [
  { name: "pauseWithTrack", label: "暂停播放时冻结背景" },
  { name: "backgroundBeat", label: "背景跳动效果" },
] as const;

const openAnimations = [
  { value: "up", label: "上浮" },
  { value: "flow", label: "流体" },
  { value: "none", label: "无动画" },
] as const;

const commentModes = [
  { value: "fullscreen", label: "全屏" },
  { value: "left", label: "左半屏" },
  { value: "right", label: "右半屏" },
] as const;

export function PlayerAppearanceSettings() {
  const id = useId();
  const { playerBackgroundType, playerType } = usePreferences();
  const options = usePlayerAppearance();
  const visible = [...(playerBackgroundType === "animation" ? fields : []), playerType === "fullscreen" ? fullscreenGradient : coverShare];
  return <FieldGroup className="gap-3">
    {visible.map(({ name, label, min, max, step }) => <Field key={name} orientation="horizontal" data-setting-name={label}>
      <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
      <Input id={`${id}-${name}`} type="number" className="w-24" min={min} max={max} step={step}
        key={options[name]} defaultValue={options[name]} onBlur={(event) => {
          const value = event.currentTarget.valueAsNumber;
          const next = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : options[name];
          event.currentTarget.value = String(next);
          changePlayerAppearance({ [name]: next });
        }} />
    </Field>)}
    <Field orientation="horizontal" data-setting-name="播放器展开动画">
      <FieldLabel htmlFor={`${id}-animation`}>播放器展开动画</FieldLabel>
      <Select items={openAnimations} value={options.openAnimation} onValueChange={(openAnimation) => { if (openAnimation) changePlayerAppearance({ openAnimation }); }}>
        <SelectTrigger id={`${id}-animation`}><SelectValue /></SelectTrigger>
        <SelectContent><SelectGroup>{openAnimations.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
      </Select>
    </Field>
    <Field orientation="horizontal" data-setting-name="评论显示模式">
      <FieldLabel htmlFor={`${id}-comments`}>评论显示模式</FieldLabel>
      <Select items={commentModes} value={options.commentDisplayMode} onValueChange={(commentDisplayMode) => { if (commentDisplayMode) changePlayerAppearance({ commentDisplayMode }); }}>
        <SelectTrigger id={`${id}-comments`}><SelectValue /></SelectTrigger>
        <SelectContent><SelectGroup>{commentModes.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
      </Select>
    </Field>
    {[...(playerBackgroundType === "animation" ? backdropControls : []), ...playerControls].map(({ name, label }) => (
      <Field key={name} orientation="horizontal" data-setting-name={label}>
        <FieldContent>
          <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
          {name === "backgroundBeat" && <FieldDescription>背景随支持音频分析的音源低频脉动。</FieldDescription>}
        </FieldContent>
        <Switch id={`${id}-${name}`} checked={options[name]} onCheckedChange={(checked) => changePlayerAppearance({ [name]: checked })} />
      </Field>
    ))}
  </FieldGroup>;
}

export function AnimatedPlayerBackdrop({ palette = defaultPalette, playing, getLowFrequencyLevel }: {
  palette?: CoverPalette;
  playing: boolean;
  getLowFrequencyLevel: () => number | undefined;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const time = useRef(0);
  const { flowSpeed, framesPerSecond, renderScale, pauseWithTrack, backgroundBeat } = usePlayerAppearance();
  const [red, green, blue] = palette;

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const animate = !pauseWithTrack || playing;
    let frame = 0;
    let last = 0;
    let bass = 0;

    function draw() {
      if (!canvas || !context) return;
      const { width, height } = canvas;
      const radius = Math.max(width, height) * (0.62 + bass * 0.14);
      context.clearRect(0, 0, width, height);
      for (let layer = 0; layer < 3; layer++) {
        const phase = time.current + layer * Math.PI * 2 / 3;
        const x = (0.5 + Math.cos(phase * 0.7) * 0.42) * width;
        const y = (0.48 + Math.sin(phase * 0.57) * 0.40) * height;
        const color = layer % 2 ? [green, blue, red] : [red, green, blue];
        const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, `rgba(${color.join(",")}, ${layer === 0 ? 0.25 : 0.14})`);
        gradient.addColorStop(1, `rgba(${color.join(",")}, 0)`);
        context.fillStyle = gradient;
        context.fillRect(0, 0, width, height);
      }
    }

    function resize() {
      if (!canvas) return;
      const ratio = Math.min(window.devicePixelRatio, 2) * renderScale / 100;
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      draw();
    }

    function tick(timestamp: number) {
      if (!last) last = timestamp;
      const elapsed = timestamp - last;
      if (elapsed >= 1000 / framesPerSecond) {
        time.current += Math.min(elapsed, 100) * flowSpeed / 16_000;
        last = timestamp;
        const level = backgroundBeat && playing ? getLowFrequencyLevel() : undefined;
        bass = level === undefined ? 0 : bass + (level - bass) * (level > bass ? 0.65 : 0.25);
        draw();
      }
      frame = requestAnimationFrame(tick);
    }

    function syncMotion() {
      cancelAnimationFrame(frame);
      last = 0;
      bass = 0;
      draw();
      if (animate && !media.matches) frame = requestAnimationFrame(tick);
    }

    resize();
    syncMotion();
    media.addEventListener("change", syncMotion);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      media.removeEventListener("change", syncMotion);
    };
  }, [red, green, blue, flowSpeed, framesPerSecond, renderScale, pauseWithTrack, backgroundBeat, playing, getLowFrequencyLevel]);

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 size-full" />;
}
