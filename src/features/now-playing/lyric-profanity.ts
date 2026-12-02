import type { LyricLine, LyricWord } from "./lyrics";

const knownWords: Record<string, string> = {
  "f**k": "fuck",
  "s**t": "shit",
  "c**t": "cunt",
  "c**k": "cock",
  "co**": "cock",
  "s**ker": "sucker",
  "****ing": "fucking",
  "b***h": "bitch",
  "d**k": "dick",
  "d**n": "damn",
  "****er": "fucker",
  "as**le": "asshole",
  "w***e": "whore",
  "n***a": "nigga",
};

const masks = new RegExp(Object.keys(knownWords).map((word) => word.replace(/\*/g, "\\*")).join("|"), "gi");
const replaceMasks = (value: string) => value.replace(masks, (mask) => knownWords[mask.toLowerCase()]);

function replaceTimedWords(words: readonly LyricWord[]) {
  const text = words.map((word) => word.text).join("");
  const replacements = Array.from(text.matchAll(masks), (match) => ({
    start: match.index,
    end: match.index + match[0].length,
    text: knownWords[match[0].toLowerCase()],
  }));

  let offset = 0;
  return words.map((word) => {
    const start = offset;
    const end = offset += word.text.length;
    let cursor = start;
    let transformed = "";
    for (const replacement of replacements) {
      const overlapStart = Math.max(start, replacement.start);
      const overlapEnd = Math.min(end, replacement.end);
      if (overlapStart >= overlapEnd) continue;
      const scale = replacement.text.length / (replacement.end - replacement.start);
      transformed += text.slice(cursor, overlapStart);
      transformed += replacement.text.slice(
        Math.round((overlapStart - replacement.start) * scale),
        Math.round((overlapEnd - replacement.start) * scale),
      );
      cursor = overlapEnd;
    }
    return {
      ...word,
      text: transformed + text.slice(cursor, end),
      romanization: word.romanization && replaceMasks(word.romanization),
    };
  });
}

export function uncensorLyricLine(line: LyricLine): LyricLine {
  return {
    ...line,
    text: replaceMasks(line.text),
    words: line.words && replaceTimedWords(line.words),
    translation: line.translation && replaceMasks(line.translation),
    romanization: line.romanization && replaceMasks(line.romanization),
  };
}
