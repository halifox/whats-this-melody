// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { uncensorLyricLine } from "./lyric-profanity";
import { buildLyrics, exportLrc, findLyricIndex, parseLrc, parseTtml } from "./lyrics";

describe("synced lyrics", () => {
  it("sorts repeated line timestamps and applies file offsets", () => {
    const lines = parseLrc("[offset:100]\n[00:05][00:01.25]hello\n[00:03.005]\n[00:02]world");
    expect(lines.map(({ start }) => start)).toEqual([1350, 2100, 3105, 5100]);
    expect(findLyricIndex(lines, 1349)).toBe(-1);
    expect(findLyricIndex(lines, 2100)).toBe(1);
    expect(findLyricIndex(lines, 3500)).toBe(2);
  });

  it("aligns translations and romanization with line and word timings", () => {
    const { lines, wordLines } = buildLyrics({
      lrc: { lyric: "[00:01.25]你好" },
      yrc: { lyric: "[1280,1000](1280,500,0)你(1780,500,0)好" },
      tlyric: { lyric: "[00:01.25]Hello" },
      romalrc: { lyric: "[00:01.27]nǐ hǎo" },
    });
    expect(wordLines[0]).toEqual({
      start: 1280,
      text: "你好",
      words: [{ start: 1280, end: 1780, text: "你" }, { start: 1780, end: 2280, text: "好" }],
      translation: "Hello",
      romanization: "nǐ hǎo",
    });
    expect(exportLrc(lines, { translation: true, romanization: false }))
      .toBe("[00:01.250]你好\n[00:01.250]Hello");
  });

  it("combines TTML word timings, inline translations, and Apple romanization", () => {
    const ttml = `<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata"
      xmlns:itunes="http://music.apple.com/lyric-ttml-internal">
      <head><metadata><itunes:transliterations><itunes:transliteration xml:lang="ja-Latn">
        <itunes:text for="L1">ko n ni chi wa</itunes:text>
      </itunes:transliteration></itunes:transliterations></metadata></head>
      <body><div><p begin="00:02.000" end="00:04.000" itunes:key="L1"><span begin="2s" end="2.5s">こん</span><span begin="2.5s" dur="1500ms">にちは</span><span ttm:role="x-translation">你好</span></p></div></body>
    </tt>`;
    expect(parseTtml(ttml)).toEqual([{
      start: 2000,
      text: "こんにちは",
      translation: "你好",
      romanization: "ko n ni chi wa",
      words: [{ start: 2000, end: 2500, text: "こん" }, { start: 2500, end: 4000, text: "にちは" }],
    }]);
    expect(parseTtml("<html>unavailable</html>")).toEqual([]);
    expect(parseTtml("<tt>unclosed")).toEqual([]);
  });
  it("restores masked words without moving timed YRC fragments", () => {
    const { wordLines } = buildLyrics({
      yrc: { lyric: "[1000,1000](1000,250,0)as(1250,150,0)**(1400,600,0)le" },
      tlyric: { lyric: "[00:01]f**k" },
    });
    const original = wordLines[0];
    const restored = uncensorLyricLine(original);
    expect(original.text).toBe("as**le");
    expect(restored.text).toBe("asshole");
    expect(restored.translation).toBe("fuck");
    expect(restored.words?.map(({ text }) => text).join("")).toBe(restored.text);
    expect(restored.words?.map(({ start, end }) => [start, end]))
      .toEqual(original.words?.map(({ start, end }) => [start, end]));
  });
});
