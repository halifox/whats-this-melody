// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, expect, test, vi } from "vitest"
import { SidebarProvider } from "@/components/ui/sidebar"
import { AccountControl } from "./account-control"
import { LibraryContext, type LibraryContextValue } from "./library-context"

vi.mock("@/features/netease/protocol/client", () => ({ neteaseAxios: { get: vi.fn(async () => ({ data: { code: 200 } })) } }))
afterEach(cleanup)

function mount(profile: LibraryContextValue["profile"] = null) {
  const openLogin = vi.fn()
  const logout = vi.fn(async () => {})
  const context: LibraryContextValue = {
    profile, mode: profile ? "uid" : null, canManageLibrary: false, isRestoring: false,
    accounts: [], likedSongIds: new Set(), notice: "", openLogin, logout,
    switchAccount: vi.fn(async () => {}), removeAccount: vi.fn(), toggleSongLike: vi.fn(async () => {}),
    openAddToPlaylist: vi.fn(), getActiveAccount: () => null, requireAccount: () => false, showNotice: vi.fn(),
  }
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <LibraryContext value={context}><SidebarProvider><AccountControl sidebar /></SidebarProvider></LibraryContext>
  </QueryClientProvider>)
  return { openLogin, logout }
}

test("sidebar guest row opens the existing login flow", async () => {
  const { openLogin } = mount()
  await userEvent.click(screen.getByRole("button", { name: "登录" }))
  expect(openLogin).toHaveBeenCalledTimes(1)
})

test("sidebar identity row exposes UID and preserves keyboard account actions", async () => {
  const { logout } = mount({ id: "123", name: "音乐用户", avatar: "" })
  const trigger = screen.getByRole("button", { name: "账号菜单" })
  expect(trigger.textContent).toContain("音乐用户")
  expect(trigger.textContent).toContain("UID 登录 · 123")
  trigger.focus()
  await userEvent.keyboard("{Enter}")
  const logoutItem = await screen.findByRole("menuitem", { name: "退出登录" })
  expect(screen.getAllByRole("menuitem")).toEqual([logoutItem])
  await userEvent.click(logoutItem)
  await userEvent.click(screen.getByRole("button", { name: "退出登录" }))
  expect(logout).toHaveBeenCalledTimes(1)
})
