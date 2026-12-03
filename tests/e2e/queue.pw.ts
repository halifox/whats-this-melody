import { expect, test } from '@playwright/test'
import { mountNeteaseFixture } from './netease-fixture'

test.beforeEach(async ({ page }) => {
  await mountNeteaseFixture(page)
})

for (const width of [320, 1440]) {
  test(`queue is a regular page with persistent player and duplicate-aware actions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(() => {
      const repeated = { id: '1', title: '重复歌曲', artists: [{ name: '测试歌手' }] }
      const current = { id: '2', title: '当前歌曲', artists: [{ name: '测试歌手' }] }
      localStorage.setItem('music.playback.v1', JSON.stringify({ queue: [repeated, current, repeated], history: [], index: 1, position: 0 }))
    })
    await page.goto('/queue')
    const main = page.getByRole('main')
    await expect(main.getByRole('heading', { name: '播放队列', exact: true })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('contentinfo', { name: '播放器' })).toBeInViewport()
    const rows = main.getByRole('listitem')
    await expect(rows).toHaveCount(3)
    await expect(main.getByRole('button', { name: '当前歌曲 测试歌手' })).toHaveAttribute('aria-current', 'true')
    const metrics = await main.evaluate((element) => ({ width: element.clientWidth, scroll: element.scrollWidth }))
    expect(metrics.scroll).toBeLessThanOrEqual(metrics.width)

    await rows.first().getByRole('button', { name: '移除 重复歌曲', exact: true }).click()
    await expect(rows).toHaveCount(2)
    await expect(rows.first().getByRole('button', { name: '当前歌曲 测试歌手' })).toHaveAttribute('aria-current', 'true')
    await main.getByRole('button', { name: '移除 重复歌曲', exact: true }).click()
    await expect(rows).toHaveCount(1)
    await expect(main.getByRole('button', { name: '当前歌曲 测试歌手' })).toHaveAttribute('aria-current', 'true')
    await main.getByRole('button', { name: '清空队列', exact: true }).click()
    await expect(main.getByText('队列为空', { exact: true })).toBeVisible()
    await expect(main.getByRole('button', { name: '清空队列', exact: true })).toBeDisabled()
    await expect(page.getByRole('contentinfo', { name: '播放器' })).toBeInViewport()
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('music.playback.v1') ?? '{}').queue)).toEqual([])
  })
}
