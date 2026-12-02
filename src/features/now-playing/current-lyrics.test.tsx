// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { CurrentLyrics } from "./current-lyrics";
import type { LyricPreferences } from "./lyric-preferences";
import { buildLyrics } from "./lyrics";

afterEach(cleanup);

it("shows the active translated line and jumps to a clicked line with the song's offset", async () => {
  const lyrics = buildLyrics({
    lrc: { lyric: "[00:02.00]第一句\n[00:07.00]第二句" },
    tlyric: { lyric: "[00:02.00]first line\n[00:07.00]second line" },
  }).lines;
  const onSeek = vi.fn();
  const settings = {
    layout: "animated", follow: false, words: false, traditional: "original",
    translation: true, animation: "slide", align: "left",
  } as LyricPreferences;
  render(<CurrentLyrics countDownShow={false} lines={lyrics} settings={settings} time={2500} seek={onSeek} offset={500} />);

  expect(screen.getByRole("button", { name: "第一句 first line" }).getAttribute("aria-current")).toBe("true");
  await userEvent.click(screen.getByRole("button", { name: "第二句 second line" }));
  expect(onSeek).toHaveBeenCalledWith(6.5);
});
