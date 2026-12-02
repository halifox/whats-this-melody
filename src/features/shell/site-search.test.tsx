// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryNavigation } from '../../../tests/support/next-navigation'
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { afterEach, expect, it } from 'vitest'
import { resetPreferences, updatePreferences } from '@/features/settings/preferences'
import { SiteSearch } from './site-search'

afterEach(() => { cleanup(); resetPreferences(); localStorage.clear() })

function Location() {
  const pathname = usePathname()
  const search = useSearchParams().toString()
  return <output data-testid="route">{pathname}{search ? `?${search}` : ""}</output>
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryNavigation><SiteSearch /><Location /><Link href="/search/albums?keyword=海边">查看专辑</Link></MemoryNavigation></QueryClientProvider>)
  return screen.getByRole<HTMLInputElement>('textbox', { name: '搜索音乐' })
}

it('submits a trimmed keyword through the normal search route and remembers it', () => {
  updatePreferences({ showHotSearch: false, enableSearchKeyword: false })
  const input = mount()
  fireEvent.change(input, { target: { value: '  夜曲 remix  ' } })
  fireEvent.submit(screen.getByRole('search'))
  expect(screen.getByTestId('route').textContent).toBe('/search/songs?keyword=%E5%A4%9C%E6%9B%B2+remix')
  expect(JSON.parse(localStorage.getItem('music.search-history') ?? '[]')).toEqual(['夜曲 remix'])
})

it('synchronizes the field when another navigation changes the search keyword', () => {
  updatePreferences({ showHotSearch: false, enableSearchKeyword: false, searchInputBehavior: 'sync' })
  const input = mount()
  fireEvent.click(screen.getByRole('link', { name: '查看专辑' }))
  expect(input.value).toBe('海边')
})
