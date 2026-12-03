import { expect, test } from '@playwright/test'
import { mountNeteaseFixture } from './netease-fixture'

for (const width of [320, 1440]) {
  test(`recent rows match player metadata and retain queue actions at ${width}px`, async ({ page }) => {
    await mountNeteaseFixture(page)
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(() => {
      const history = ['很长的歌曲名称'.repeat(8), '另一首历史歌曲'].map((title, index) => ({
        id: String(index + 1), title, artists: [{ name: '很长的歌手名称'.repeat(8) }],
      }))
      localStorage.setItem('music.playback.v1', JSON.stringify({ queue: [history[0]], history, index: 0, position: 0 }))
    })
    await page.goto('/history')
    const main = page.locator('#main-content')
    const rows = main.getByRole('listitem')
    await expect(rows).toHaveCount(2)
    const current = rows.first().getByRole('button').first()
    const cover = rows.first().locator('[data-slot="avatar"]')
    const player = page.getByRole('contentinfo', { name: '播放器' }).locator('[data-player-zone="track"]')
    await expect(cover).toBeVisible()
    const coverSize = await cover.evaluate((element) => element.getBoundingClientRect().width)
    expect(coverSize).toBe(width < 640 ? 36 : 40)
    const typography = async (locator: typeof current) => locator.evaluate((element) => {
      const style = getComputedStyle(element)
      return [style.fontSize, style.fontWeight, style.lineHeight, style.textOverflow, style.whiteSpace]
    })
    expect(await typography(current.locator('span').first())).toEqual(await typography(player.locator('span.truncate').first()))
    expect(await typography(current.locator('span').nth(1))).toEqual(await typography(player.locator('span.truncate').nth(1)))
    const bounds = await main.evaluate((element) => ({ width: element.clientWidth, scrollWidth: element.scrollWidth }))
    expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.width)
    await rows.nth(1).getByRole('button', { name: '加入队列', exact: true }).click()
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('music.playback.v1') ?? '{}').queue.length)).toBe(2)
    await expect(rows).toHaveCount(2)
    await main.getByRole('button', { name: '清空历史', exact: true }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '取消', exact: true }).click()
    await expect(rows).toHaveCount(2)
    await expect(page.getByRole('contentinfo', { name: '播放器' })).toBeInViewport()
  })
}
