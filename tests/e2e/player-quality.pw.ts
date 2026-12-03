import { expect, test } from '@playwright/test'
import { mountNeteaseFixture } from './netease-fixture'

for (const width of [320, 1024, 1280]) {
  test(`player quality fits the label and file size at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 })
    await page.addInitScript((width) => {
      localStorage.setItem('music.preferences', JSON.stringify({ songLevel: width === 320 ? 'lossless' : 'hires' }))
      localStorage.setItem('music.playback.v1', JSON.stringify({
        queue: [{ id: '100', title: '音质验收音轨', artists: [] }],
        history: [],
        index: 0,
      }))
    }, width)
    await mountNeteaseFixture(page, ({ path }) => ({
      code: 200,
      data: path === '/xeapi/song/music/detail/get' ? Object.fromEntries(Object.entries({
        l: 4.1, m: 6.2, h: 10.3, sq: 32.7, hr: 128, je: 102.9, jm: 181.1, sk: 31.9,
      }).map(([key, size]) => [key, { size: size * 1048576 }])) : [],
    }))
    await page.goto('/')
    const bar = page.getByRole('contentinfo', { name: '播放器' })
    if (width === 320) await bar.getByRole('button', { name: '音量与音质' }).click()
    const sound = width === 320 ? page.getByRole('dialog', { name: '音量与音质' }) : bar
    const quality = sound.getByRole('combobox', { name: '播放音质' })
    const label = quality.locator('[data-slot="select-value"]')
    await expect(label).toHaveText(width === 320 ? '无损音质 SQ' : '高解析度无损 Hi-Res')
    expect(await label.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)

    await quality.press('Enter')
    const option = page.getByRole('option', { name: '高解析度无损 Hi-Res' })
    const size = option.getByText('128.0 MB')
    await expect(size).toBeVisible()
    await expect.poll(() => size.evaluate((element) => {
      const item = element.closest('[role="option"]')!
      return item.getBoundingClientRect().right - element.getBoundingClientRect().right -
        parseFloat(getComputedStyle(item).paddingRight)
    })).toBeGreaterThanOrEqual(-1)
    const sizes = page.getByRole('option').getByText(/^[\d.]+ MB$/)
    await expect(sizes).toHaveCount(8)
    const edges = await sizes.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().right))
    expect(Math.max(...edges) - Math.min(...edges)).toBeLessThanOrEqual(1)
    const menu = page.getByRole('listbox')
    const menuBounds = (await menu.boundingBox())!
    expect(menuBounds.x).toBeGreaterThanOrEqual(0)
    expect(menuBounds.x + menuBounds.width).toBeLessThanOrEqual(width + 1)
    if (width > 320) {
      await expect.poll(async () => {
        const menuBounds = (await menu.boundingBox())!
        const buttonBounds = (await quality.boundingBox())!
        return Math.abs(menuBounds.x + menuBounds.width - buttonBounds.x - buttonBounds.width)
      }).toBeLessThanOrEqual(1)
    }
  })
}
