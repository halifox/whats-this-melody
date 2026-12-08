// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { PropsWithChildren } from "react";
import { changeLyricPreference, resetLyricPreferences } from "./lyric-preferences";
import { useTrackLyrics } from "./lyric-query";

const mock = vi.hoisted(() => ({ official: vi.fn(), ttml: vi.fn() }));
vi.mock("@/lib/browser-http", () => ({ createBrowserClient: () => ({ get: mock.ttml }) }));
vi.mock("@/features/netease/protocol/client", () => ({ neteaseAxios: { get: mock.official } }));
vi.mock("@/features/streaming/servers", () => ({ loadStreamingLyrics: vi.fn() }));

afterEach(() => {
  cleanup();
  resetLyricPreferences();
  vi.resetAllMocks();
});

const track = { id: "123", title: "Fixture", artists: [] };
const official = { lrc: { lyric: "[00:00]Official lyrics" } };
const ttml = '<tt><body><p begin="0s" end="2s">TTML lyrics</p></body></tt>';

function renderLyrics() {
  const client = new QueryClient();
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useTrackLyrics(track), { wrapper }).result;
}

it("loads automatic sources concurrently and uses official lyrics for unavailable TTML", async () => {
  mock.official.mockResolvedValue({ data: official });
  mock.ttml.mockResolvedValue({ data: "" });
  const result = renderLyrics();
  await waitFor(() => expect(result.current.data?.lines[0].text).toBe("Official lyrics"));
  expect(mock.ttml).toHaveBeenCalledOnce();
  expect(mock.official).toHaveBeenCalledOnce();
});

it("waits for the preferred TTML request before starting official lyrics and honors offline TTML settings in auto mode", async () => {
  let finish!: (value: { data: string }) => void;
  mock.ttml.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  mock.official.mockResolvedValue({ data: official });
  changeLyricPreference("onlineTtml", false);
  changeLyricPreference("source", "ttml");
  const result = renderLyrics();
  await waitFor(() => expect(mock.ttml).toHaveBeenCalledOnce());
  expect(mock.official).not.toHaveBeenCalled();
  act(() => finish({ data: ttml }));
  await waitFor(() => expect(result.current.data?.lines[0].text).toBe("TTML lyrics"));
  await waitFor(() => expect(mock.official).toHaveBeenCalledOnce());
  act(() => changeLyricPreference("source", "auto"));
  await waitFor(() => expect(result.current.data?.lines[0].text).toBe("Official lyrics"));
  expect(mock.ttml).toHaveBeenCalledOnce();
});
