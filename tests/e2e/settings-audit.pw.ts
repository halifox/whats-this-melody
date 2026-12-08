import { expect, test } from '@playwright/test'
import { mountNeteaseFixture } from './netease-fixture'

test.beforeEach(async ({ page }) => { await mountNeteaseFixture(page) })

test('volume has a name on the actual slider and descriptions reach controls', async ({ page }) => {
  await page.goto('/wyy/settings/playback')
  const volume = page.locator('#main-content').getByRole('slider', { name: '音量', exact: true })
  await expect(volume).toHaveAttribute('aria-labelledby', /.+/)
  await volume.focus()
  await expect(volume).toBeFocused()
  await volume.press('ArrowLeft')
  await expect(volume).toHaveValue('99')
  await expect(page.getByRole('spinbutton', { name: '音乐渐入渐出' })).toHaveAccessibleDescription('设置为 0 秒可关闭。')
  await page.goto('/wyy/settings/appearance')
  await expect(page.getByRole('switch', { name: '动态封面' })).toHaveAccessibleDescription('请先正常登录')
})

test('keyboard setting navigation focuses the destination with a static reduced motion marker', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/wyy/settings')
  const search = page.getByRole('searchbox', { name: '搜索设置' })
  await search.fill('主题模式')
  await search.press('ArrowDown')
  const result = page.getByRole('navigation', { name: '设置搜索结果' }).getByRole('link', { name: /主题模式/ })
  await expect(result).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/settings\/appearance\?focus=appearance-theme$/)
  await expect(page.getByRole('group', { name: '主题模式' }).getByRole('button').first()).toBeFocused()
  const row = page.locator('[data-setting-name="主题模式"]')
  await expect(row).toHaveClass(/music-setting-focus/)
  await expect.poll(() => row.evaluate((node) => getComputedStyle(node).outlineStyle)).toBe('solid')
})

test('conditional setting links explain the requirement and focus its enabling control', async ({ page }) => {
  await page.goto('/wyy/settings')
  await page.getByRole('searchbox', { name: '搜索设置' }).fill('真实 IP 地址')
  await expect(page.getByText('请先开启使用真实 IP 地址', { exact: true })).toBeVisible()
  await page.getByRole('navigation', { name: '设置搜索结果' }).getByRole('link', { name: /^真实 IP 地址/ }).click()
  await expect(page.getByRole('switch', { name: '使用真实 IP 地址' })).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: '当前不可用' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: '真实 IP 地址', exact: true })).toHaveCount(0)
})

test('lyric filter results reveal collapsed controls before focusing them', async ({ page }) => {
  await page.goto('/wyy/settings')
  await page.getByRole('searchbox', { name: '搜索设置' }).fill('正则表达式')
  await page.getByRole('navigation', { name: '设置搜索结果' }).getByRole('link').click()
  await expect(page.getByRole('textbox', { name: '正则表达式（每行一个）' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: '正则表达式（每行一个）' })).toBeFocused()
})

for (const path of ['/wyy/settings/invalid', '/wyy/settings/network/extra']) {
  test(`rejects invalid settings path ${path}`, async ({ page }) => {
    const response = await page.goto(path)
    expect(response?.status()).toBe(404)
    await expect(page.getByRole('heading', { name: '找不到此页面' })).toBeVisible()
  })
}

test('settings confirmation names the action and display lists expose items', async ({ page }) => {
  await page.goto('/wyy/settings')
  await page.getByRole('button', { name: '重置设置', exact: true }).click()
  await expect(page.getByRole('alertdialog').getByRole('button', { name: '重置设置', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await page.goto('/wyy/settings/shortcuts')
  await expect(page.getByRole('list', { name: '页面快捷键' }).getByRole('listitem')).toHaveCount(11)
  await page.goto('/wyy/settings/about')
  await expect(page.getByRole('list', { name: '内容服务' }).getByRole('listitem')).toHaveCount(2)
})
