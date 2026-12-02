import { useEffect, useId, useRef, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { LyricPreferences } from "./lyric-preferences";
import { useLyricText } from "./lyric-text";
import { findLyricIndex, type LyricLine } from "./lyrics";

export function CurrentLyrics({ lines, time, settings, seek, countDownShow, offset }: {
  lines: readonly LyricLine[];
  time: number;
  settings: LyricPreferences;
  seek: (seconds: number) => void;
  countDownShow: boolean;
  offset: number;
}) {
  const active = findLyricIndex(lines, time);
  const transform = useLyricText(settings.traditional, settings.punctuation);
  const id = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const activeLine = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const container = viewport.current;
    const line = activeLine.current;
    if (active < 0 && settings.follow) container?.scrollTo({ top: 0 });
    if (!container || !line || !settings.follow) return;
    const top = line.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - container.clientHeight * settings.anchor / 100;
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    container.scrollTo({ top, behavior: motion || !settings.spring || settings.animation !== "slide" ? "instant" : "smooth" });
  }, [active, lines, settings.follow, settings.anchor, settings.spring, settings.animation]);

  const remaining = lines[0].start - time;
  const countDown = countDownShow && lines[0].start >= 4000 && remaining > 0 && remaining <= 4000;

  const style = { paddingInline: settings.padding, fontFamily: settings.font || undefined, mixBlendMode: settings.blend } as CSSProperties;
  const primaryStyle = {
    fontSize: settings.layout === "standard" || !settings.adaptive ? `${settings.layout === "standard" ? Math.min(settings.size, 24) : settings.size}px`
      : `clamp(1.2rem, 4vw, ${settings.size}px)`,
    fontWeight: settings.weight,
  };
  return <div ref={viewport} style={style} className="relative max-h-[45dvh] min-h-36 overflow-y-auto overscroll-contain lg:max-h-[65dvh]" aria-label="同步歌词" aria-describedby={id}>
    {countDown && <div aria-hidden="true" className="flex gap-1.5 px-3 py-3">
      {[1, 2, 3, 4].map((beat) => <span key={beat} className={cn("size-1.5 rounded-full", Math.ceil(remaining / 1000) >= beat ? "bg-primary" : "bg-muted")} />)}
    </div>}
    <p id={id} className="sr-only">选择任一歌词行跳转到对应时间。</p>
    <ol className="grid pb-16" style={{ rowGap: settings.lineSpacing }}>
      {lines.map((line, index) => {
        const current = active === index;
        const secondary = [
          { key: "translation", text: settings.translation && line.translation, size: settings.translationSize },
          { key: "romanization", text: settings.romanization && line.romanization, size: settings.romanizationSize },
        ];
        if (settings.swap) secondary.reverse();
        return <li key={`${line.start}:${index}`}>
          <Button variant={current ? "secondary" : "ghost"} ref={current ? activeLine : undefined} aria-current={current ? "true" : undefined}
            aria-label={[transform(line.text) || "间奏", ...secondary.flatMap(({ text }) => text ? [transform(text)] : [])].join(" ")}
            className={cn("block h-auto w-full whitespace-normal py-2", settings.animation === "fade" && "motion-safe:transition-all motion-safe:duration-500", settings.blur && active >= 0 && Math.abs(index - active) > 1 && "blur-[1px] hover:blur-none focus-visible:blur-none")}
            style={{ textAlign: settings.align } as CSSProperties}
            onClick={() => seek(Math.max(0, (line.start - offset) / 1000))}>
            <span className="block whitespace-pre-wrap leading-snug" style={primaryStyle}>
              {current && settings.words && line.words
                ? line.words.map((word, wordIndex) => {
                  const progress = Math.min(1, Math.max(0, (time - word.start) / Math.max(1, word.end - word.start)));
                  const style = progress > 0 && progress < 1
                    ? { backgroundImage: `linear-gradient(90deg, var(--primary) ${progress * 100}%, color-mix(in oklab, var(--foreground) 60%, transparent) ${progress * 100}%)` }
                    : undefined;
                  return <span key={`${word.start}:${wordIndex}`} style={style}
                    className={style ? "bg-clip-text text-transparent" : progress >= 1 ? "text-primary" : "text-foreground/60"}>
                    {settings.romanization && settings.romanizeWords && word.romanization
                      ? <ruby>{transform(word.text)}<rt>{word.romanization}</rt></ruby>
                      : transform(word.text)}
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
