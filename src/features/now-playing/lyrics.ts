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

export function parseLrc(content = ""): LyricLine[] {
  const offset = Number(content.match(/\[offset:([+-]?\d+)\]/i)?.[1] ?? 0);
  const lines = new Map<number, LyricLine>();
  for (const row of content.split(/\r?\n/)) {
    const tags = Array.from(row.matchAll(/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g));
    const text = row.replace(/\[\d+:\d{1,2}(?:[.:]\d{1,3})?\]/g, "").trim();
    if (!tags.length) continue;
    for (const [, minutes, seconds, fraction = ""] of tags) {
      const start = Math.max(0, (Number(minutes) * 60 + Number(seconds)) * 1000 + Number(fraction.padEnd(3, "0")) + offset);
      const previous = lines.get(start);
      lines.set(start, { start, text: [previous?.text, text].filter(Boolean).join("\n") });
    }
  }
  return Array.from(lines.values()).sort((left, right) => left.start - right.start);
}

export function parseYrc(content = ""): LyricLine[] {
  return content.split(/\r?\n/).flatMap((row) => {
    const line = row.match(/^\[(\d+),(\d+)\](.*)$/);
    if (!line) return [];
    const [, start, , rawWords] = line;
    const words = Array.from(rawWords.matchAll(/\((\d+),(\d+),\d+\)(.*?)(?=\(\d+,\d+,\d+\)|$)/g),
      ([, begin, duration, text]) => ({ start: Number(begin), end: Number(begin) + Number(duration), text }),
    );
    if (!words.length) return [];
    return [{ start: Number(start), text: words.map(({ text }) => text).join(""), words }];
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
  return lines.flatMap((line) => {
    const minutes = Math.floor(line.start / 60_000).toString().padStart(2, "0");
    const seconds = ((line.start % 60_000) / 1000).toFixed(3).padStart(6, "0");
    const content = [line.text, options.translation && line.translation, options.romanization && line.romanization];
    return content.flatMap((text) => typeof text === "string"
      ? text.split("\n").map((part) => `[${minutes}:${seconds}]${part}`)
      : []);
  }).join("\n");
}

export function parseTtmlTime(value: string | null) {
  if (!value) return undefined;
  if (/^\d+(?:\.\d+)?(?:ms|s)$/.test(value)) return parseFloat(value) * (value.endsWith("ms") ? 1 : 1000);
  const components = value.split(":");
  if (components.length > 3 || components.some((part) => !/^\d+(?:\.\d+)?$/.test(part))) return undefined;
  return components.reduce((seconds, part) => seconds * 60 + Number(part), 0) * 1000;
}

function roleOf(element: Element) {
  return element.getAttribute("ttm:role")
    ?? element.getAttributeNS("http://www.w3.org/ns/ttml#metadata", "role");
}

function supplementalRole(element: Element) {
  const role = roleOf(element);
  if (role === "x-translation") return "translation";
  if (role === "x-roman" || role === "x-transliteration") return "romanization";
  return undefined;
}

export function parseTtml(content: string): LyricLine[] {
  const document = new DOMParser().parseFromString(content, "application/xml");
  if (document.querySelector("parsererror")) return [];
  const supplements = new Map<string, Pick<LyricLine, "translation" | "romanization"> & { romanizedWords?: LyricWord[] }>();

  for (const tag of ["translation", "transliteration"] as const) {
    for (const group of document.getElementsByTagNameNS("*", tag)) {
      const type = tag === "translation" ? "translation" : "romanization";
      for (const entry of group.getElementsByTagNameNS("*", "text")) {
        const key = entry.getAttribute("for");
        const value = entry.textContent?.trim();
        if (!key || !value) continue;
        const previous = supplements.get(key) ?? {};
        if (previous[type]) continue;
        const romanizedWords = type === "romanization"
          ? Array.from(entry.getElementsByTagNameNS("*", "span")).flatMap((span) => {
            const word = readTtmlWord(span, span.textContent ?? "");
            return word ? [word] : [];
          })
          : previous.romanizedWords;
        supplements.set(key, { ...previous, [type]: value, romanizedWords });
      }
    }
  }

  return Array.from(document.getElementsByTagNameNS("*", "p")).flatMap((paragraph) => {
    const start = parseTtmlTime(paragraph.getAttribute("begin"));
    if (start === undefined) return [];
    const key = paragraph.getAttribute("itunes:key");
    const { romanizedWords, ...supplemental } = key ? { ...supplements.get(key) } : {};
    const words: LyricWord[] = [];
    let text = "";
    for (const node of paragraph.childNodes) {
      if (node.nodeType !== 1) {
        const raw = node.textContent ?? "";
        if (!raw.includes("\n") || raw.trim()) text += raw;
        continue;
      }
      const element = node as Element;
      const content = element.textContent ?? "";
      const type = supplementalRole(element);
      if (type) {
        supplemental[type] = content.trim();
        continue;
      }
      if (roleOf(element) === "x-bg") continue;
      const romanization = Array.from(element.children).find((child) => supplementalRole(child) === "romanization" || child.localName === "rt");
      const wordText = romanization
        ? Array.from(element.childNodes).filter((child) => child !== romanization).map((child) => child.textContent ?? "").join("")
        : content;
      const word = readTtmlWord(element, wordText);
      if (word) {
        const precedingSpace = text.match(/\s+$/)?.[0];
        if (precedingSpace && words.length) words[words.length - 1].text += precedingSpace;
        const romanized = romanization?.textContent?.trim() || romanizedWords?.find((entry) => Math.abs(entry.start - word.start) < 50)?.text;
        words.push(romanized ? { ...word, romanization: romanized } : word);
      }
      text += wordText;
    }
    if (!text.trim()) return [];
    return [{ start, text: text.trim(), words: words.length ? words : undefined, ...supplemental }];
  }).sort((left, right) => left.start - right.start);
}

function readTtmlWord(span: Element, text: string): LyricWord | undefined {
  const start = parseTtmlTime(span.getAttribute("begin"));
  if (start === undefined) return undefined;
  const end = parseTtmlTime(span.getAttribute("end")) ?? start + (parseTtmlTime(span.getAttribute("dur")) ?? 0);
  return { start, end, text };
}

export function matchesLyricFilter(value: string, keywords: readonly string[], expressions: readonly RegExp[]) {
  return keywords.some((keyword) => value.toLowerCase().includes(keyword)) || expressions.some((expression) => expression.test(value));
}
