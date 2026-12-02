// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, expect, test, vi } from "vitest"

import { FirstRunDialog } from "."

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

test("keeps the first-use notice open until the end of the notice has been reached", async () => {
  const user = userEvent.setup()
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} })
  render(<FirstRunDialog />)
  expect(await screen.findByRole("dialog", { name: "首次使用说明" })).toBeTruthy()
  expect((screen.getByRole("button", { name: "知晓并继续" }) as HTMLButtonElement).disabled).toBe(true)
  await user.keyboard("{Escape}")
  expect(screen.getByRole("dialog", { name: "首次使用说明" })).toBeTruthy()
})

test("shows the notice again when the accepted version is outdated", async () => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} })
  localStorage.setItem("music.first-run.accepted-version", "0")
  render(<FirstRunDialog />)
  expect(await screen.findByRole("dialog", { name: "首次使用说明" })).toBeTruthy()
})
