import { parseLrcLike, parseYrc as parseAmllYrc, stringifyLrc, type LyricLine as AmllLine } from "@applemusic-like-lyrics/lyric";
import { toAmllLyrics, TTMLParser } from "@applemusic-like-lyrics/ttml";

export interface LyricWord {
  start: number;
  end: number;
  text: string;
  romanization?: string;
}

export interface LyricLine {
  start: number;
  text: string;
  words?: LyricWord[];
  isDuet?: boolean;
  translation?: string;
  romanization?: string;
}

export interface LyricResponse {
  lrc?: { lyric: string };
  yrc?: { lyric: string };
  tlyric?: { lyric: string };
  romalrc?: { lyric: string };
  ytlrc?: { lyric: string };
  yromalrc?: { lyric: string };
  nolyric?: boolean;
}

const lyricMarker = "\uE000";
const lrcTag = /\[\d+:\d{1,2}(?:[.:]\d{1,3})?\]/g;

export function parseLrc(content = ""): LyricLine[] {
  if (typeof content !== "string") return [];
  const offset = Number(content.match(/\[offset:([+-]?\d+)\]/i)?.[1] ?? 0);
  // Use the row index as AMLL's text so timed blanks and literal lyric text survive.
  const rows = content.split(/\r?\n/).flatMap((row) => {
    const tags = row.match(lrcTag);
    if (!tags) return [];
    const text = row.replace(lrcTag, "").trim();
    return tags.map((tag) => ({ tag, text }));
  });
  const plain = rows.map(({ tag }, index) => `${tag.replace(/^\[0+(?=\d)/, "[")}${index}`).join("\n");
  const timed = parseLrcLike(plain, { mode: "plain" }).lines.map((line) => ({
    start: Math.max(0, line.startTime + offset),
    index: Number(line.words[0].word),
  })).sort((left, right) => left.start - right.start || left.index - right.index);
  const lines = new Map<number, LyricLine>();
  for (const { start, index } of timed) {
    const { text } = rows[index];
    const previous = lines.get(start);
    lines.set(start, { start, text: [previous?.text, text].filter(Boolean).join("\n") });
  }
  return Array.from(lines.values());
}

export function parseYrc(content = ""): LyricLine[] {
  if (typeof content !== "string") return [];
  // NetEase also uses nonzero word flags. Nonempty markers preserve blank fragments,
  // trailing spaces, and literal parentheses through AMLL's background-vocal handling.
  const normalized = content.split(/\r?\n/).filter((row) => /^\[\d+,\d+\]/.test(row)).map((row) =>
    row.replace(/\((\d+),(\d+),\d+\)/g, "($1,$2,0)" + lyricMarker) + lyricMarker,
  ).join("\n");
  return parseAmllYrc(normalized).filter((line) => line.words.length).map((line) => {
    const words = line.words.map(({ startTime, endTime, word }, index) => ({
      start: startTime,
      end: endTime,
      text: word.slice(1, index === line.words.length - 1 ? -1 : undefined),
    }));
    return { start: line.startTime, text: words.map(({ text }) => text).join(""), words };
  }).sort((left, right) => left.start - right.start);
}

/**
 * Supplemental tracks can be slightly offset from the primary timestamps.
 * Attach each supplemental line once, to the nearest primary line.
 */
function align(lines: LyricLine[], supplemental: LyricLine[], key: "translation" | "romanization") {
  for (const line of supplemental) {
    let nearest: LyricLine | undefined;
    let distance = 1001;
    for (const candidate of lines) {
      const difference = Math.abs(candidate.start - line.start);
      if (difference < distance) {
        distance = difference;
        nearest = candidate;
      }
      if (candidate.start > line.start + distance) break;
    }
    if (nearest && line.text) nearest[key] = [nearest[key], line.text].filter(Boolean).join("\n");
  }
}

export function buildLyrics(response: LyricResponse) {
  const lines = parseLrc(response.lrc?.lyric);
  const wordLines = parseYrc(response.yrc?.lyric);
  const translation = parseLrc(response.tlyric?.lyric);
  const romanization = parseLrc(response.romalrc?.lyric);
  const wordTranslation = parseLrc(response.ytlrc?.lyric);
  const wordRomanization = parseLrc(response.yromalrc?.lyric);
  align(lines, translation, "translation");
  align(lines, romanization, "romanization");
  align(wordLines, wordTranslation.length ? wordTranslation : translation, "translation");
  align(wordLines, wordRomanization.length ? wordRomanization : romanization, "romanization");
  return { lines, wordLines, yrc: response.yrc?.lyric ?? "" };
}

export function findLyricIndex(lines: readonly LyricLine[], time: number) {
  let low = 0;
  let high = lines.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (lines[middle].start <= time) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

export function exportLrc(
  lines: readonly LyricLine[],
  options: { translation: boolean; romanization: boolean },
) {
  const rows = lines.flatMap((line) => {
    const texts = [line.text, options.translation && line.translation, options.romanization && line.romanization];
    return texts.flatMap((text) => typeof text === "string" ? text.split("\n").map((part): AmllLine => ({
      startTime: Math.round(line.start),
      endTime: Math.round(line.start),
      words: [{ word: lyricMarker + part, startTime: line.start, endTime: line.start }],
      translatedLyric: "",
      romanLyric: "",
      isBG: false,
      isDuet: false,
    })) : []);
  });
  return stringifyLrc(rows).replace(/^(\[[\d:.]+\])\uE000/gm, "$1");
}

const ttmlMetadataNamespace = "http://www.w3.org/ns/ttml#metadata";
const itunesNamespace = "http://music.apple.com/lyric-ttml-internal";
const ttmlTime = /^(?:\d+(?:\.\d+)?m?s|(?:\d+(?:\.\d+)?:){0,2}\d+(?:\.\d+)?)$/;

function ttmlSeconds(value: string | null) {
  if (!value || !ttmlTime.test(value)) return undefined;
  if (value.endsWith("ms")) return Number(value.slice(0, -2)) / 1000;
  if (value.endsWith("s")) return Number(value.slice(0, -1));
  return value.split(":").reduce((seconds, part) => seconds * 60 + Number(part), 0);
}

function ttmlRole(element: Element) {
  return element.getAttributeNS(ttmlMetadataNamespace, "role") ?? element.getAttribute("ttm:role");
}

function normalizeTtmlTiming(element: Element) {
  const begin = ttmlSeconds(element.getAttribute("begin"));
  if (begin === undefined) {
    element.removeAttribute("begin");
    element.removeAttribute("end");
    return undefined;
  }
  const end = ttmlSeconds(element.getAttribute("end")) ?? begin + (ttmlSeconds(element.getAttribute("dur")) ?? 0);
  element.setAttribute("begin", `${begin}s`);
  element.setAttribute("end", `${end}s`);
  return begin;
}

export function parseTtml(content: string): LyricLine[] {
  if (typeof content !== "string" || typeof DOMParser === "undefined") return [];
  try {
    const parser = new DOMParser();
    const source = parser.parseFromString(content, "application/xml");
    if (source.querySelector("parsererror") || source.documentElement.localName !== "tt") return [];

    // AMLL requires Apple-style keys and sidecar tag names and explicit word end times.
    const document = parser.parseFromString("<tt><head><iTunesMetadata/></head><body/></tt>", "application/xml");
    const body = document.querySelector("body")!;
    const head = document.querySelector("head")!;
    for (const agent of source.getElementsByTagNameNS(ttmlMetadataNamespace, "agent")) {
      if (agent.parentElement?.closest("head")) head.append(document.importNode(agent, true));
    }
    const sidecar = document.querySelector("iTunesMetadata")!;
    const lineMetadata = new Map<string, { start: number; wordRomanizations: Map<number, string | undefined> }>();
    const keysBySource = new Map<string, string[]>();
    for (const original of source.getElementsByTagNameNS("*", "p")) {
      const paragraph = document.importNode(original, true);
      const begin = normalizeTtmlTiming(paragraph);
      if (begin === undefined) continue;
      const sourceKey = original.getAttributeNS(itunesNamespace, "key") ?? original.getAttribute("itunes:key");
      const key = `line-${body.childElementCount}`;
      paragraph.setAttributeNS(itunesNamespace, "itunes:key", key);
      body.append(paragraph);
      if (sourceKey) keysBySource.set(sourceKey, [...keysBySource.get(sourceKey) ?? [], key]);

      const wordRomanizations = new Map<number, string | undefined>();
      for (const span of paragraph.children) {
        const role = ttmlRole(span);
        if (role === "x-transliteration") span.setAttributeNS(ttmlMetadataNamespace, "ttm:role", "x-roman");
        if (role === "x-bg" || role === "x-translation" || role === "x-roman" || role === "x-transliteration") continue;
        const ruby = Array.from(span.children).find((child) =>
          child.localName === "rt" || ["x-roman", "x-transliteration"].includes(ttmlRole(child) ?? ""),
        );
        const romanization = ruby?.textContent?.trim();
        ruby?.remove();
        const start = normalizeTtmlTiming(span);
        if (start !== undefined) wordRomanizations.set(Math.round(start * 1000), romanization);
      }
      lineMetadata.set(key, { start: begin * 1000, wordRomanizations });
    }
    for (const tag of ["translation", "transliteration"] as const) {
      const group = document.createElement(`${tag}s`);
      const entries = document.createElement(tag);
      group.append(entries);
      sidecar.append(group);
      const keys = new Set<string>();
      for (const entry of source.getElementsByTagNameNS("*", tag)) {
        for (const item of entry.getElementsByTagNameNS("*", "text")) {
          const sourceKey = item.getAttribute("for");
          if (!sourceKey || !keysBySource.has(sourceKey) || !item.textContent?.trim() || keys.has(sourceKey)) continue;
          keys.add(sourceKey);
          for (const key of keysBySource.get(sourceKey) ?? []) {
            const text = document.createElement("text");
            text.setAttribute("for", key);
            text.append(...Array.from(item.childNodes, (node) => document.importNode(node, true)));
            for (const span of text.getElementsByTagNameNS("*", "span")) normalizeTtmlTiming(span);
            entries.append(text);
          }
        }
      }
    }

    const parsed = TTMLParser.parse(content, { domParser: { parseFromString: () => document } });
    const roles = toAmllLyrics(parsed).lines.filter((line) => !line.isBG);
    const hasDuet = roles.some((line) => line.isDuet);
    return parsed.lines.flatMap((line, index) => {
      const metadata = line.id && lineMetadata.get(line.id);
      if (!metadata || !line.text) return [];
      const { start, wordRomanizations } = metadata;
      const romanization = line.romanizations?.[0];
      const translation = line.translations?.[0]?.text;
      const words = line.words?.filter((word) => wordRomanizations.has(word.startTime)).map((word) => {
        const roman = wordRomanizations.get(word.startTime)
          || romanization?.words?.find((entry) => Math.abs(entry.startTime - word.startTime) < 50)?.text;
        return {
          start: word.startTime,
          end: word.endTime,
          text: word.text + (word.endsWithSpace ? " " : ""),
          ...(roman ? { romanization: roman } : {}),
        };
      });
      return [{
        start,
        text: line.text,
        ...(hasDuet ? { isDuet: Boolean(roles[index]?.isDuet) } : {}),
        words: words?.length ? words : undefined,
        ...(translation ? { translation } : {}),
        ...(romanization ? { romanization: romanization.text } : {}),
      }];
    }).sort((left, right) => left.start - right.start);
  } catch {
    return [];
  }
}

export function matchesLyricFilter(value: string, keywords: readonly string[], expressions: readonly RegExp[]) {
  return keywords.some((keyword) => value.toLowerCase().includes(keyword)) || expressions.some((expression) => expression.test(value));
}
