// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, expect, test, vi } from "vitest"
import { HomePage } from "./home-page"

const state = vi.hoisted(() => ({
  current: { id: "1", title: "继续的歌曲", artists: [{ name: "歌手" }] },
  history: [{ id: "2", title: "最近的歌曲", artists: [{ name: "歌手" }] }],
  status: "paused",
  resume: vi.fn(), pause: vi.fn(), play: vi.fn(), enqueue: vi.fn(),
}))
vi.mock("@/features/player/player-context", () => ({ usePlayer: () => state }))
vi.mock("@/features/library/library-context", () => ({ useLibrary: () => ({ profile: null, canManageLibrary: false }) }))
vi.mock("@/features/settings/preferences", () => ({ usePreferences: () => ({ showHomeGreeting: true, homePageSections: [] }) }))
vi.mock("@/features/now-playing/track-display", () => ({
  Artwork: () => null,
  TrackListItem: ({ track, onPlay, children }: { track: { title: string }; onPlay: () => void; children: React.ReactNode }) => <div><button onClick={onPlay}>{track.title}</button>{children}</div>,
}))
afterEach(() => { cleanup(); vi.clearAllMocks() })

test("resumes the current queue and starts recent tracks using the displayed history", async () => {
  const user = userEvent.setup()
  render(<HomePage />)
  expect(screen.getByText("继续的歌曲")).toBeTruthy()
  expect(screen.getByRole("link", { name: "最近播放" }).getAttribute("href")).toBe("/history")
  await user.click(screen.getByRole("button", { name: "继续播放" }))
  expect(state.resume).toHaveBeenCalledOnce()
  await user.click(screen.getByRole("button", { name: "最近的歌曲" }))
  expect(state.play).toHaveBeenCalledWith(state.history[0], state.history)
  await user.click(screen.getByRole("button", { name: "加入队列" }))
  expect(state.enqueue).toHaveBeenCalledWith(state.history[0])
})
