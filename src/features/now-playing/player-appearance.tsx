import { useEffect, useId, useRef } from "react";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { usePreferences } from "@/features/settings/preferences";
import { changePlayerAppearance, usePlayerAppearance } from "./player-appearance-preferences";

export type CoverPalette = [number, number, number];
const defaultPalette: CoverPalette = [104, 92, 216];

const fields = [
  { name: "flowSpeed", label: "流动速度", min: 1, max: 10, step: 1 },
  { name: "framesPerSecond", label: "帧率上限", min: 10, max: 60, step: 5 },
  { name: "renderScale", label: "渲染比例 (%)", min: 20, max: 100, step: 5 },
] as const;

const coverShare = { name: "coverShare", label: "封面区域宽度 (%)", min: 30, max: 65, step: 1 } as const;
const fullscreenGradient = { name: "fullscreenGradient", label: "全屏封面渐变强度 (%)", min: 0, max: 100, step: 5 } as const;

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
    {playerBackgroundType === "animation" && <Field orientation="horizontal" data-setting-name="暂停播放时冻结背景">
      <FieldLabel htmlFor={`${id}-pause`}>暂停播放时冻结背景</FieldLabel>
      <Switch id={`${id}-pause`} checked={options.pauseWithTrack} onCheckedChange={(pauseWithTrack) => changePlayerAppearance({ pauseWithTrack })} />
    </Field>}
  </FieldGroup>;
}

export function AnimatedPlayerBackdrop({ palette = defaultPalette, playing }: { palette?: CoverPalette; playing: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const time = useRef(0);
  const { flowSpeed, framesPerSecond, renderScale, pauseWithTrack } = usePlayerAppearance();
  const [red, green, blue] = palette;

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const animate = !pauseWithTrack || playing;
    let frame = 0;
    let last = 0;

    function draw() {
      if (!canvas || !context) return;
      const { width, height } = canvas;
      const radius = Math.max(width, height) * 0.62;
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
        draw();
      }
      frame = requestAnimationFrame(tick);
    }

    function syncMotion() {
      cancelAnimationFrame(frame);
      last = 0;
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
  }, [red, green, blue, flowSpeed, framesPerSecond, renderScale, pauseWithTrack, playing]);

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 size-full" />;
}
