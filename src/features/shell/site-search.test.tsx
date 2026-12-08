// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryNavigation } from '../../../tests/support/next-navigation'
import { stubNeteaseFetch } from '../../../tests/support/netease-fetch'
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { afterEach, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { resetPreferences, updatePreferences } from '@/features/settings/preferences'
import { SiteSearch } from './site-search'

afterEach(() => { cleanup(); resetPreferences(); localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

function Location() {
  const pathname = usePathname()
  const search = useSearchParams().toString()
  return <output data-testid="route">{pathname}{search ? `?${search}` : ""}</output>
}

function mount(initialPath?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryNavigation initialPath={initialPath}><SiteSearch /><Location /><Link href="/search/albums?keyword=海边">查看专辑</Link></MemoryNavigation></QueryClientProvider>)
  return screen.getByRole<HTMLInputElement>('combobox', { name: '搜索音乐' })
}

it('submits a trimmed keyword through the normal search route and remembers it', async () => {
  updatePreferences({ showHotSearch: false, enableSearchKeyword: false })
  const input = mount()
  fireEvent.change(input, { target: { value: '  夜曲 remix  ' } })
  fireEvent.submit(screen.getByRole('search'))
  await waitFor(() => expect(screen.getByTestId('route').textContent).toBe('/wyy/search/songs?keyword=%E5%A4%9C%E6%9B%B2+remix'))
  expect(JSON.parse(localStorage.getItem('music.search-history') ?? '[]')).toEqual(['夜曲 remix'])
})

it('synchronizes the field when another navigation changes the search keyword', () => {
  updatePreferences({ showHotSearch: false, enableSearchKeyword: false, searchInputBehavior: 'sync' })
  const input = mount()
  fireEvent.click(screen.getByRole('link', { name: '查看专辑' }))
  expect(input.value).toBe('海边')
})

it('opens a fresh search URL when selecting history from the current search', async () => {
  updatePreferences({ showHotSearch: false, enableSearchKeyword: false, showSearchHistory: true, searchInputBehavior: 'clear' })
  localStorage.setItem('music.search-history', JSON.stringify([null, '夜曲', '海边']))
  const input = mount('/search/songs?keyword=old&keep=1&keep=2#fragment')
  fireEvent.change(input, { target: { value: '' } })
  fireEvent.focus(input)
  fireEvent.click(screen.getByRole('option', { name: '海边' }))

  await waitFor(() => expect(screen.getByTestId('route').textContent).toBe('/wyy/search/songs?keyword=%E6%B5%B7%E8%BE%B9'))
  expect(input.value).toBe('')
  expect(JSON.parse(localStorage.getItem('music.search-history') ?? '[]')).toEqual(['海边', '夜曲'])
})

it('clears history only after confirmation and without submitting a search', async () => {
  const user = userEvent.setup()
  updatePreferences({ showHotSearch: false, enableSearchKeyword: false, showSearchHistory: true })
  localStorage.setItem('music.search-history', JSON.stringify(['夜曲']))
  const input = mount()
  await user.click(input)
  await user.click(await screen.findByRole('button', { name: '清除搜索历史' }))
  expect(localStorage.getItem('music.search-history')).toBe('["夜曲"]')
  await user.click(screen.getByRole('button', { name: '取消' }))
  expect(localStorage.getItem('music.search-history')).toBe('["夜曲"]')
  await user.click(input)
  await user.click(await screen.findByRole('button', { name: '清除搜索历史' }))
  await user.click(screen.getByRole('button', { name: '确认清除' }))

  expect(screen.getByTestId('route').textContent).toBe('/')
  expect(input.value).toBe('')
  expect(localStorage.getItem('music.search-history')).toBe('[]')
})

it('makes the clear-history action reachable by Tab outside the option list', async () => {
  const user = userEvent.setup()
  updatePreferences({ showHotSearch: false, enableSearchKeyword: false, showSearchHistory: true })
  localStorage.setItem('music.search-history', JSON.stringify(['键盘测试']))
  const input = mount()
  await user.click(input)
  const clear = await screen.findByRole('button', { name: '清除搜索历史' })
  expect(screen.queryByRole('option', { name: '清除搜索历史' })).toBeNull()
  await user.tab()
  expect(document.activeElement).toBe(clear)
  await user.tab({ shift: true })
  expect(document.activeElement).toBe(input)
  await user.tab()
  expect(document.activeElement).toBe(clear)
  await user.keyboard('{Enter}')
  await user.click(screen.getByRole('button', { name: '确认清除' }))
  expect(localStorage.getItem('music.search-history')).toBe('[]')
  await waitFor(() => expect(document.activeElement).toBe(input))
  expect(screen.getByTestId('route').textContent).toBe('/')
})

it('shows hot search metadata and reads clipboard only from an explicit action', async () => {
  const user = userEvent.setup()
  const clipboard = vi.spyOn(navigator.clipboard, 'readText')
    .mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'))
    .mockResolvedValueOnce('  剪贴板关键词  ')
  updatePreferences({ showHotSearch: true, enableSearchKeyword: false })
  stubNeteaseFetch(() => Response.json({
    code: 200, data: [{ searchWord: '热搜词', content: '新碟首发', score: 136683 }],
  }))
  const input = mount()
  await user.click(input)
  const hotTerm = await screen.findByRole('option', { name: /热搜词/ })
  expect(hotTerm.textContent).toContain('新碟首发')
  expect(hotTerm.textContent).toContain('136683')
  fireEvent.contextMenu(input)
  expect(clipboard).not.toHaveBeenCalled()
  await user.click(screen.getByRole('menuitem', { name: '粘贴并搜索' }))
  expect(screen.getByTestId('route').textContent).toBe('/')

  await waitFor(() => expect(document.querySelector('[data-slot="dropdown-menu-content"]')).toBeNull())
  await user.click(await screen.findByRole('button', { name: '搜索框操作' }))
  await user.click(await screen.findByRole('menuitem', { name: '粘贴并搜索' }))
  await waitFor(() => expect(screen.getByTestId('route').textContent).toBe(`/wyy/search/songs?${new URLSearchParams({ keyword: '剪贴板关键词' })}`))
})
