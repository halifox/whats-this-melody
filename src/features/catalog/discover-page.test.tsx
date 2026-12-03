// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, expect, test, vi } from "vitest"
import { MemoryNavigation } from "../../../tests/support/next-navigation"
import { useSearchParams } from "next/navigation"
import { PlayerProvider } from "@/features/player/player-context"
import { stubNeteaseFetch } from "../../../tests/support/netease-fetch"
import { decodeXeapiRequest } from "../../../tests/support/netease-xeapi"
import { DiscoverPage } from "./discover-page"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function SearchParams() {
  return <output data-testid="filters">{useSearchParams().toString()}</output>
}

test("playlist selection shows grouped hot categories and preserves unrelated query values", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {})
  const user = userEvent.setup()
  const categories: string[] = []
  stubNeteaseFetch(async (request) => {
    if (request.url.endsWith("/playlist/catalogue")) {
      return Response.json({
        code: 200, categories: { 0: "语种", 1: "风格" },
        sub: [{ name: "华语", category: 0, hot: true }, { name: "爵士", category: 1 }],
      })
    }
    const params = decodeXeapiRequest(new URLSearchParams(await request.text()))
    const category = params.get("cat")!
    categories.push(category)
    return Response.json({ code: 200, playlists: [{ id: 61, name: `${category}推荐样例` }] })
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryNavigation initialPath="/discover/playlists?tag=a&tag=b">
        <PlayerProvider resolveURL={async () => "https://audio.example.test/track.mp3"}>
          <DiscoverPage /><SearchParams />
        </PlayerProvider>
      </MemoryNavigation>
    </QueryClientProvider>,
  )

  await screen.findByRole("link", { name: "全部推荐样例" })
  await user.click(screen.getByRole("combobox", { name: "歌单分类" }))
  const hotCategory = within(await screen.findByRole("group", { name: "语种" })).getByRole("option", { name: /华语/ })
  expect(within(hotCategory).getByLabelText("热门分类")).toBeTruthy()
  expect(within(screen.getByRole("group", { name: "风格" })).getByRole("option", { name: "爵士" })).toBeTruthy()
  await user.click(hotCategory)
  await screen.findByRole("link", { name: "华语推荐样例" })
  expect(categories).toEqual(["全部", "华语"])
  await waitFor(() => {
    const params = new URLSearchParams(screen.getByTestId("filters").textContent)
    expect(params.getAll("tag")).toEqual(["a", "b"])
    expect(params.get("cat")).toBe("华语")
  })
})
