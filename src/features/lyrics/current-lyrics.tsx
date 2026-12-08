import { useEffect, useId, useRef, type CSSProperties } from "react";
import { SkeletonLine } from "@/components/ui/skeleton-line";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { LyricPreferences } from "./lyric-preferences";
import { useLyricText } from "./lyric-text";
import { findLyricIndex, type LyricLine } from "./lyrics";

export const lyricViewportClass = "relative h-[45dvh] min-h-36 overflow-y-auto overscroll-contain lg:h-[65dvh]";
const lyricLineClass = "block h-auto w-full whitespace-normal px-4 py-2";

export function CurrentLyrics({ lines, time, settings, seek, countDownShow, offset, className, loading }: {
  lines: readonly LyricLine[];
  time: number;
  settings: LyricPreferences;
  seek: (seconds: number) => void;
  countDownShow: boolean;
  offset: number;
  className?: string;
  loading?: boolean;
}) {
  const active = findLyricIndex(lines, time);
  const transform = useLyricText(settings);
  const id = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const activeLine = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const container = viewport.current;
    const line = activeLine.current;
    if (!container || !settings.follow) return;
    const top = line ? line.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - container.clientHeight * settings.anchor / 100 : 0;
    const target = Math.max(0, Math.min(container.scrollHeight - container.clientHeight, top));
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !settings.spring || settings.animation !== "slide") {
      container.scrollTop = target;
      return;
    }
    const from = container.scrollTop;
    if (Math.abs(target - from) < 1) return;
    let start: number | undefined;
    let frame: number;
    const tick = (now: number) => {
      start ??= now;
      const elapsed = (now - start) / 1000;
      // Underdamped spring with a stationary start and a decaying overshoot.
      const displacement = Math.exp(-10 * elapsed) * (Math.cos(14 * elapsed) + 10 / 14 * Math.sin(14 * elapsed));
      if (elapsed >= 0.7) {
        container.scrollTop = target;
        return;
      }
      container.scrollTop = target + (from - target) * displacement;
      frame = requestAnimationFrame(tick);
    };
    const stop = () => cancelAnimationFrame(frame);
    frame = requestAnimationFrame(tick);
    container.addEventListener("wheel", stop, { passive: true, once: true });
    container.addEventListener("touchstart", stop, { passive: true, once: true });
    return () => {
      stop();
      container.removeEventListener("wheel", stop);
      container.removeEventListener("touchstart", stop);
    };
  }, [active, lines, settings.follow, settings.anchor, settings.spring, settings.animation, settings.size, settings.lineSpacing, settings.hidePlayed]);

  const firstStart = lines[0]?.start ?? 0;
  const remaining = firstStart - time;
  const countDown = countDownShow && firstStart >= 4000 && remaining > 0 && remaining <= 4000;

  const style = { paddingInline: settings.padding, fontFamily: settings.font || undefined, mixBlendMode: settings.blend } as CSSProperties;
  const primaryStyle = {
    fontSize: settings.layout === "standard" || !settings.adaptive ? `${settings.layout === "standard" ? Math.min(settings.size, 24) : settings.size}px`
      : `clamp(1.2rem, 4vw, ${settings.size}px)`,
    fontWeight: settings.weight,
  };
  return <div ref={viewport} style={style} className={cn(lyricViewportClass, className)} aria-label="同步歌词" aria-describedby={id} aria-busy={loading || undefined}>
    {countDown && <div aria-hidden="true" className="flex gap-1.5 px-3 py-3">
      {[1, 2, 3, 4].map((beat) => <span key={beat} className={cn("size-1.5 rounded-full", Math.ceil(remaining / 1000) >= beat ? "bg-primary" : "bg-muted")} />)}
    </div>}
    <p id={id} className="sr-only">选择任一歌词行跳转到对应时间。</p>
    {loading && <span role="status" className="sr-only">正在加载歌词</span>}
    <ol className="grid pb-16" style={{ rowGap: settings.lineSpacing }} aria-hidden={loading || undefined}>
      {loading ? Array.from({ length: 6 }, (_, index) => <li key={index} className={lyricLineClass} style={primaryStyle}>
        <div className="leading-snug">
          <SkeletonLine className={cn(index % 2 ? "w-3/5" : "w-4/5", settings.align === "center" && "mx-auto", settings.align === "right" && "ml-auto")} />
        </div>
      </li>) : lines.map((line, index) => {
        const current = active === index;
        const secondary = [
          { key: "translation", text: settings.translation && line.translation, size: settings.translationSize },
          { key: "romanization", text: settings.romanization && line.romanization, size: settings.romanizationSize },
        ];
        if (settings.swap) secondary.reverse();
        const hidden = settings.hidePlayed && index < active;
        const alignment = line.isDuet === undefined ? settings.align : line.isDuet === Boolean(settings.reverseDuet) ? "left" : "right";
        const words = line.words;
        const fullText = words?.map((word) => word.text).join("") ?? line.text;
        let wordStart = 0;
        return <li key={`${line.start}:${index}`} className={hidden ? "invisible" : undefined} aria-hidden={hidden || undefined}>
          <Button variant={current ? "secondary" : "ghost"} ref={current ? activeLine : undefined} aria-current={current ? "true" : undefined}
            aria-label={[transform(line.text) || "间奏", ...secondary.flatMap(({ text }) => text ? [transform(text)] : [])].join(" ")}
            className={cn(lyricLineClass, settings.animation === "fade" && "motion-safe:transition-all motion-safe:duration-500", settings.blur && active >= 0 && Math.abs(index - active) > 1 && "blur-[1px] hover:blur-none focus-visible:blur-none")}
            style={{ textAlign: alignment } as CSSProperties}
            tabIndex={hidden ? -1 : undefined}
            onClick={() => seek(Math.max(0, (line.start - offset) / 1000))}>
            <span className="block whitespace-pre-wrap leading-snug" style={primaryStyle}>
              {current && settings.words && words
                ? words.map((word, wordIndex) => {
                  const progress = Math.min(1, Math.max(0, (time - word.start) / Math.max(1, word.end - word.start)));
                  const text = transform(word.text, fullText, wordStart);
                  wordStart += word.text.length;
                  const fadeHalfWidth = (settings.wordFadeWidth ?? 0.3) / 2;
                  const edge = `${progress * 100}%`;
                  const start = 2 * (1 - progress) * fadeHalfWidth;
                  const end = 2 * progress * fadeHalfWidth;
                  const style = progress > 0 && progress < 1
                    ? { backgroundImage: `linear-gradient(90deg, var(--primary) calc(${edge} - ${start}em), color-mix(in oklab, var(--foreground) 60%, transparent) calc(${edge} + ${end}em))` }
                    : undefined;
                  return <span key={`${word.start}:${wordIndex}`} style={style}
                    className={style ? "bg-clip-text text-transparent" : progress >= 1 ? "text-primary" : "text-foreground/60"}>
                    {settings.romanization && settings.romanizeWords && word.romanization
                      ? <ruby>{text}<rt>{word.romanization}</rt></ruby>
                      : text}
                  </span>;
                })
                : transform(line.text) || "♪"}
            </span>
            {secondary.map(({ key, text, size }) => text && <span key={key} className="mt-1 block whitespace-pre-line leading-relaxed text-muted-foreground" style={{ fontSize: `clamp(.75rem, 2.8vw, ${size}px)` }}>{transform(text)}</span>)}
          </Button>
        </li>;
      })}
    </ol>
  </div>;
}
