import { useEffect, useState } from "react";
import { usePreferences } from "@/features/settings/preferences";
import type { PlayerTrack } from "@/features/player/engine/player";
import { lyricOffsetKey, useLyricPreferences, type LyricPreferences } from "./lyric-preferences";
import type { LyricLine } from "./lyrics";

type Transform = (value: string) => string;
const identity: Transform = (value) => value;

type TextSettings = Pick<LyricPreferences, "traditional" | "punctuation" | "bracketStyle" | "customBrackets">;

export function useLyricText(settings: TextSettings) {
  const { traditional } = settings;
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
  return (value: string, line = value, start = 0) => convert(replaceLyricBrackets(value, settings, line, start));
}

export function replaceLyricBrackets(value: string, { punctuation, bracketStyle, customBrackets }: Omit<TextSettings, "traditional">, line = value, start = 0) {
  if (bracketStyle === "original" || !bracketStyle) return punctuation ? value.replace(/[()（）]/g, "") : value;
  const custom = (customBrackets?.trim() || "-");
  const pair = bracketStyle === "angle" ? ["〔", "〕"]
    : bracketStyle === "corner" ? ["「", "」"]
    : bracketStyle === "custom" && Array.from(custom).length === 2 && !custom.includes("-") && new Set(custom).size > 1 ? Array.from(custom) : undefined;
  const wholeLine = /^\s*[(（][^()（）]*[)）]\s*$/.test(line);
  const separator = bracketStyle === "custom" ? custom : "-";
  return value.replace(/[()（）]/g, (match, index: number) => {
    const opening = match === "(" || match === "（";
    if (pair) return pair[opening ? 0 : 1];
    if (wholeLine) return "";
    if (opening) return ` ${separator} `;
    return line.slice(start + index + 1).trim() ? " " : "";
  });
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
