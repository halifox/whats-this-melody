import { useEffect, useState } from "react";
import { usePreferences } from "@/features/settings/preferences";
import type { PlayerTrack } from "@/features/player/engine/player";
import { lyricOffsetKey, useLyricPreferences } from "./lyric-preferences";
import type { LyricLine } from "./lyrics";

type Transform = (value: string) => string;
const identity: Transform = (value) => value;

export function useLyricText(traditional: string, punctuation: boolean) {
  const [active, setActive] = useState<{ variant: string; convert: Transform }>();
  useEffect(() => {
    if (traditional === "original") return;
    let mounted = true;
    void import("opencc-js").then(({ Converter }) => {
      if (!mounted) return;
      const convert = traditional === "simplified"
        ? Converter({ from: "t", to: "cn" })
        : Converter({ from: "cn", to: traditional === "hong-kong" ? "hk" : traditional === "taiwan" ? "tw" : "t" });
      setActive({ variant: traditional, convert });
    }).catch(() => { /* Keep original text when the dictionary cannot load. */ });
    return () => { mounted = false; };
  }, [traditional]);
  const convert = active?.variant === traditional ? active.convert : identity;
  return (value: string) => convert(punctuation ? value.replace(/[()（）]/g, "") : value);
}

export function lyricTextLines(line: LyricLine, settings: { translation: boolean; romanization: boolean; swap: boolean }) {
  const translation = settings.translation && line.translation;
  const romanization = settings.romanization && line.romanization;
  return [line.text, ...(settings.swap ? [romanization, translation] : [translation, romanization])].filter((part): part is string => !!part);
}

export function useLyricClockOffset(track: PlayerTrack | undefined, outputLatency: number) {
  const { offsets } = useLyricPreferences();
  const { audioLatencyHint, audioDelayCompensation } = usePreferences();
  const trackOffset = track ? offsets[lyricOffsetKey(track)] ?? 0 : 0;
  return trackOffset + (audioLatencyHint === "playback" ? audioDelayCompensation - outputLatency * 1000 : 0);
}
