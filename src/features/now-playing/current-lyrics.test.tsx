// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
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

it("hides past lines after seeking, and reverses the duet's primary and secondary sides", () => {
  const lyrics = [
    { start: 0, text: "Lead", isDuet: false },
    { start: 4000, text: "Reply", isDuet: true },
  ];
  const settings = { layout: "animated", traditional: "original", align: "center", hidePlayed: true } as LyricPreferences;
  const props = { countDownShow: false, lines: lyrics, seek: vi.fn(), offset: 0 };
  const { rerender } = render(<CurrentLyrics {...props} settings={settings} time={4200} />);
  expect(screen.queryByRole("button", { name: "Lead" })).toBeNull();
  expect(screen.getByRole("button", { name: "Reply" }).style.textAlign).toBe("right");
  rerender(<CurrentLyrics {...props} settings={{ ...settings, reverseDuet: true }} time={2500} />);
  expect(screen.getByRole("button", { name: "Lead" }).style.textAlign).toBe("right");
  expect(screen.getByRole("button", { name: "Reply" }).style.textAlign).toBe("left");
});

it("uses the fade width for a timed word and preserves its position when replacing split brackets", () => {
  const lyrics = [{ start: 0, text: "Lead(Reply)", words: [
    { start: 0, end: 1000, text: "Lead" },
    { start: 1000, end: 1100, text: "(" },
    { start: 1100, end: 2100, text: "Reply" },
    { start: 2100, end: 2300, text: ")" },
  ] }];
  const settings = { layout: "animated", words: true, traditional: "original", bracketStyle: "corner", wordFadeWidth: 0.2 } as LyricPreferences;
  const props = { countDownShow: false, lines: lyrics, seek: vi.fn(), offset: 0, time: 1600 };
  const { rerender } = render(<CurrentLyrics {...props} settings={settings} />);
  expect(screen.getByRole("button", { name: "Lead「Reply」" })).toBeTruthy();
  expect(screen.getByText("Reply").getAttribute("style")).toContain("0.1em");
  rerender(<CurrentLyrics {...props} settings={{ ...settings, wordFadeWidth: 0.8 }} />);
  expect(screen.getByText("Reply").getAttribute("style")).toContain("0.4em");
});


it("animates playback following with a damped spring that transiently overshoots", () => {
  const frames: FrameRequestCallback[] = [];
  const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((frame) => frames.push(frame));
  const caf = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  try {
    const lyrics = [{ start: 1000, text: "First" }, { start: 4000, text: "Second" }];
    const settings = { layout: "animated", traditional: "original", follow: true, spring: true, animation: "slide", anchor: 25 } as LyricPreferences;
    const props = { countDownShow: false, lines: lyrics, seek: vi.fn(), offset: 0, settings };
    const { container, rerender } = render(<CurrentLyrics {...props} time={0} />);
    const viewport = container.firstElementChild as HTMLElement;
    Object.defineProperties(viewport, { clientHeight: { value: 200 }, scrollHeight: { value: 600 } });
    const line = screen.getByRole("button", { name: "Second" });
    vi.spyOn(line, "getBoundingClientRect").mockReturnValue({ top: 250 } as DOMRect);
    rerender(<CurrentLyrics {...props} time={4000} />);
    expect(viewport.scrollTop).toBe(0);
    act(() => frames.shift()?.(0));
    act(() => frames.shift()?.(70));
    expect(viewport.scrollTop).toBeGreaterThan(0);
    expect(viewport.scrollTop).toBeLessThan(200);
    act(() => frames.shift()?.(224));
    expect(viewport.scrollTop).toBeGreaterThan(200);
    act(() => frames.shift()?.(700));
    expect(viewport.scrollTop).toBe(200);
  } finally {
    raf.mockRestore();
    caf.mockRestore();
  }
});
