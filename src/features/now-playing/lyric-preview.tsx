import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { CurrentLyrics } from "./current-lyrics";
import type { LyricPreferences } from "./lyric-preferences";
import type { LyricLine } from "./lyrics";

const sample: readonly LyricLine[] = [
  {
    start: 0,
    text: "晚风（轻轻）吹过",
    translation: "The evening breeze passes softly",
    romanization: "Wǎnfēng (qīngqīng) chuīguò",
    words: [
      { start: 0, end: 950, text: "晚风", romanization: "Wǎnfēng" },
      { start: 950, end: 2100, text: "（轻轻）", romanization: "qīngqīng" },
      { start: 2100, end: 3300, text: "吹过", romanization: "chuīguò" },
    ],
  },
  {
    start: 3700,
    text: "灯火照亮归途",
    translation: "The lights guide us home",
    romanization: "Dēnghuǒ zhàoliàng guītú",
    isDuet: true,
    words: [
      { start: 3700, end: 4600, text: "灯火", romanization: "Dēnghuǒ" },
      { start: 4600, end: 5500, text: "照亮", romanization: "zhàoliàng" },
      { start: 5500, end: 6500, text: "归途", romanization: "guītú" },
    ],
  },
  { start: 6800, text: "我们一起走向清晨", isDuet: false, translation: "Together we walk into the morning", romanization: "Wǒmen yìqǐ zǒuxiàng qīngchén" },
];
const duration = 9600;

export function LyricPreview({ settings }: { settings: LyricPreferences }) {
  const id = useId();
  const [time, setTime] = useState(1400);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    let frame: number;
    let previous: number | undefined;
    function update(now: number) {
      const elapsed = now - (previous ?? now);
      previous = now;
      setTime((current) => (current + elapsed) % duration);
      frame = requestAnimationFrame(update);
    }
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  return <FieldSet aria-labelledby={id}>
    <FieldLegend variant="label" id={id}>歌词预览</FieldLegend>
    <div className="max-h-48 overflow-hidden rounded-md border">
      <CurrentLyrics lines={sample} settings={settings} time={time} countDownShow={false} offset={0}
        seek={(seconds) => setTime(seconds * 1000)} className="h-48 max-h-48 lg:max-h-48" />
    </div>
    <Button variant="outline" size="sm" className="self-start" onClick={() => setPlaying((current) => !current)}>
      {playing ? "暂停预览" : "播放预览"}
    </Button>
  </FieldSet>;
}
