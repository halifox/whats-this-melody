// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryNavigation } from '../../../tests/support/next-navigation'
import { afterEach, expect, test, vi } from "vitest"
import { stubNeteaseFetch } from "../../../tests/support/netease-fetch"

import { decodeEapiRequest } from "../../../tests/support/netease-wire"
import { decodeXeapiRequest } from "../../../tests/support/netease-xeapi"

import { createPlayer } from "@/features/player/engine/player"
import { resolveNeteaseUrl } from "@/lib/netease"

import { SearchPage } from "./search-page"

const playback = vi.hoisted(() => ({
  player: undefined as ReturnType<typeof createPlayer> | undefined,
}))
vi.mock("@/features/player/player-context", () => ({
  usePlayer: () => playback.player,
}))
vi.mock("@/features/song-actions", () => ({
  SongActions: () => null,
  BatchSongActions: () => null,
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test("search results play through the player using the selected result queue", async () => {
  const audio = document.createElement("audio")
  const playAudio = vi.spyOn(audio, "play").mockResolvedValue()
  vi.spyOn(audio, "pause").mockImplementation(() => {})
  vi.spyOn(audio, "load").mockImplementation(() => {})
  playback.player = createPlayer({ audio, resolveURL: resolveNeteaseUrl })
  const requests: Request[] = []
  stubNeteaseFetch(vi.fn(async (input: Request) => {
    const url = new URL(input.url)
    requests.push(input)
    if (url.pathname.endsWith("/cloudsearch/pc")) {
      return Response.json({
        result: {
          songCount: 2,
          songs: [
            { id: 21, name: "晴天", ar: [{ id: 301, name: "周杰伦" }], dt: 269000 },
            { id: 22, name: "七里香", ar: [{ id: 301, name: "周杰伦" }], dt: 298000 },
          ],
        },
      })
    }
    if (url.pathname.endsWith("/song/enhance/player/url/v1")) return Response.json({ data: [{ url: "http://m704.music.126.net/audio.mp3" }] })
    return Response.json({ result: { artist: [{ id: 301, name: "周杰伦" }] } })
  }))

  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryNavigation initialPath={"/search/songs?keyword=周杰伦"}>
        <SearchPage />
      </MemoryNavigation>
    </QueryClientProvider>,
  )

  await userEvent.click(await screen.findByRole("button", { name: "播放 七里香" }))

  await waitFor(() => expect(playAudio).toHaveBeenCalledTimes(1))
  expect(playback.player.getSnapshot().current).toMatchObject({ id: "22", title: "七里香", duration: 298 })
  expect(playback.player.getSnapshot().queue.map((track) => track.id)).toEqual(["21", "22"])
  const search = requests.find((request) => new URL(request.url).pathname.endsWith("/cloudsearch/pc"))
  const playbackRequest = requests.find((request) => new URL(request.url).pathname.endsWith("/song/enhance/player/url/v1"))
  expect(decodeEapiRequest("/eapi/cloudsearch/pc", new URLSearchParams(await search?.text())))
    .toMatchObject({ s: "周杰伦", type: "1" })
  expect(decodeXeapiRequest(new URLSearchParams(await playbackRequest?.text())).get("ids")).toBe("[22]")
  expect(screen.getByRole("heading", { name: "相关歌手与专辑" })).toBeTruthy()
  expect(audio.src).toBe("https://m701.music.126.net/audio.mp3")
})
