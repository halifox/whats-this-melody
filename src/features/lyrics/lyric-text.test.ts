import { expect, it } from "vitest";
import { replaceLyricBrackets } from "./lyric-text";

it("uses paired symbols or separators and keeps standalone parentheticals readable", () => {
  const settings = { punctuation: false, customBrackets: " · " };
  expect(replaceLyricBrackets("Lead（Reply）", { ...settings, bracketStyle: "dash" })).toBe("Lead - Reply");
  expect(replaceLyricBrackets("Lead（Reply）", { ...settings, bracketStyle: "custom" })).toBe("Lead · Reply");
  expect(replaceLyricBrackets("（Reply）", { ...settings, bracketStyle: "custom" })).toBe("Reply");
  expect(replaceLyricBrackets("（Reply）", { ...settings, bracketStyle: "angle" })).toBe("〔Reply〕");
  expect(replaceLyricBrackets("（Reply）", { ...settings, bracketStyle: "original", punctuation: true })).toBe("Reply");
  expect(replaceLyricBrackets("（Reply）", { ...settings, bracketStyle: "original" })).toBe("（Reply）");
});
