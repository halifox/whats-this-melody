import { useQuery } from '@tanstack/react-query'
import { Clock3, Search, Trash2, TrendingUp, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { createSerializer, parseAsString, useQueryState } from 'nuqs'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { Button } from '@/components/ui/button'
import { Combobox, ComboboxCollection, ComboboxContent, ComboboxGroup, ComboboxInput, ComboboxItem, ComboboxLabel, ComboboxList, ComboboxSeparator } from '@/components/ui/combobox'
import { InputGroupAddon, InputGroupButton } from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import { usePreferences } from '@/features/settings/preferences'
import { neteaseAxios as axios } from '@/lib/browser-http'
import { localJsonStorage, onLocalStorageChange } from '@/lib/local-storage'

const historyKey = 'music.search-history'
const limit = 30

interface SearchHistory {
  history: string[]
  remember: (term: string) => void
  clear: () => void
}

const useSearchHistory = create<SearchHistory>()(persist(
  (set) => ({
    history: [],
    remember: (term) => set(({ history }) => ({
      history: [term, ...history.filter((item) => item !== term)].slice(0, limit),
    })),
    clear: () => set({ history: [] }),
  }),
  {
    name: historyKey,
    skipHydration: true,
    storage: localJsonStorage<string[]>(),
    partialize: ({ history }) => history,
    merge: (stored, state) => ({
      ...state,
      history: Array.isArray(stored) ? stored.filter((term): term is string => typeof term === 'string').slice(0, limit) : [],
    }),
  },
))
onLocalStorageChange(historyKey, useSearchHistory.persist.rehydrate)

const keywordParser = parseAsString.withDefault('')
const serializeSearch = createSerializer({ keyword: keywordParser })

type SearchOption = { label: string; value: string; action: 'suggestion' | 'history' | 'hot' | 'clear'; rank?: number }
type SearchGroup = { value: string; items: SearchOption[] }

export function SiteSearch() {
  const preferences = usePreferences()
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const router = useRouter()
  const [committedKeyword] = useQueryState('keyword', keywordParser)
  const keyword = pathname.startsWith('/search') ? committedKeyword : ''
  const syncKey = preferences.searchInputBehavior === 'sync' ? `${pathname}?${search}` : null
  const [focused, setFocused] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const history = useSearchHistory((state) => state.history)
  const remember = useSearchHistory((state) => state.remember)
  const clearHistory = useSearchHistory((state) => state.clear)
  const [debounced, setDebounced] = useState('')
  const [input, setInput] = useState(keyword)
  const [lastSync, setLastSync] = useState({ key: syncKey, keyword })
  const field = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  if (lastSync.key !== syncKey || lastSync.keyword !== keyword) {
    setLastSync({ key: syncKey, keyword })
    if (syncKey !== null) setInput(keyword)
  }

  const defaultSearch = useQuery({
    queryKey: ['search-default', preferences.realIP, preferences.useRealIP],
    queryFn: ({ signal }) => axios.get<{ data?: { showKeyword?: string; realkeyword?: string } }>('/search/default', { signal }).then(({ data }) => data),
    enabled: preferences.enableSearchKeyword,
    staleTime: 60_000,
    retry: false,
  })
  const defaultKeyword = preferences.enableSearchKeyword ? defaultSearch.data?.data : undefined
  const typed = input.trim()

  useEffect(() => { void useSearchHistory.persist.rehydrate() }, [])

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebounced(typed), 250)
    return () => window.clearTimeout(timeout)
  }, [typed])

  const hot = useQuery({
    queryKey: ['search-hot', preferences.realIP, preferences.useRealIP],
    queryFn: ({ signal }) => axios.get<{ data?: { searchWord: string }[] }>('/search/hot/detail', { signal }).then(({ data }) => data),
    enabled: focused && !typed && preferences.showHotSearch,
    staleTime: 15 * 60 * 1000,
  })
  const suggestions = useQuery({
    queryKey: ['search-suggestions', preferences.realIP, preferences.useRealIP, debounced],
    queryFn: ({ signal }) => axios.get<{ result?: { allMatch?: { keyword: string }[] } }>(
      '/search/suggest',
      { params: { keywords: debounced, type: 'mobile' }, signal },
    ).then(({ data }) => data),
    enabled: focused && Boolean(debounced) && preferences.enableSearchKeyword,
  })
  const suggestionTerms = preferences.enableSearchKeyword && typed === debounced ? suggestions.data?.result?.allMatch?.slice(0, 8) ?? [] : []
  const hotTerms = preferences.showHotSearch ? hot.data?.data?.slice(0, 10) ?? [] : []
  const groups: SearchGroup[] = []
  if (typed && suggestionTerms.length) {
    groups.push({ value: '搜索建议', items: suggestionTerms.map(({ keyword }) => ({ label: keyword, value: keyword, action: 'suggestion' })) })
  }
  if (!typed && preferences.showSearchHistory && history.length) {
    groups.push({
      value: '最近搜索',
      items: [
        ...history.map((term): SearchOption => ({ label: term, value: term, action: 'history' })),
        { label: '清除搜索历史', value: 'clear-history', action: 'clear' },
      ],
    })
  }
  if (!typed && hotTerms.length) {
    groups.push({ value: '热搜榜', items: hotTerms.map(({ searchWord }, index) => ({ label: searchWord, value: searchWord, action: 'hot', rank: index + 1 })) })
  }

  function submitSearch(value: string) {
    const term = value.trim() || defaultKeyword?.realkeyword?.trim()
    if (!term) return
    remember(term)
    setFocused(false)
    field.current?.blur()
    setInput(preferences.searchInputBehavior === 'clear' ? '' : term)
    router.push(serializeSearch('/search/songs', { keyword: term }))
  }

  return (
    <form role="search" onSubmit={(event) => { event.preventDefault(); submitSearch(input) }} className="w-full min-w-0 sm:max-w-sm"
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget) || panel.current?.contains(event.relatedTarget)) return
        setFocused(false)
        if (preferences.searchInputBehavior === 'clear') setInput('')
        else if (preferences.searchInputBehavior === 'sync') setInput(keyword)
      }}>
      <Combobox<SearchOption> items={groups} filter={null} value={null} inputValue={input} openOnInputClick
        open={focused && !dismissed && groups.length > 0} highlightItemOnHover={false}
        onOpenChange={(open, details) => {
          if (open || details.reason === 'escape-key' || details.reason === 'focus-out' || details.reason === 'outside-press') {
            setDismissed(!open)
          }
        }}
        onInputValueChange={(value, details) => {
          if (details.reason !== 'input-change') return
          setInput(value)
          setDismissed(false)
        }}
        onValueChange={(option, details) => {
          if (!option) return
          if (option.action === 'clear') {
            details.cancel()
            clearHistory()
          } else submitSearch(option.value)
        }}>
        <ComboboxInput ref={field} aria-label="搜索音乐" showTrigger={false} autoComplete="off" spellCheck={false}
          placeholder={defaultKeyword?.showKeyword || '搜索歌曲、歌手或播客'} data-shell-search
          onFocus={() => {
            if (preferences.searchInputBehavior === 'sync' && !focused) setInput(keyword)
            setFocused(true)
            setDismissed(false)
          }}>
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupAddon align="inline-end" className="hidden sm:flex">
            {input ? <InputGroupButton variant="ghost" size="icon-xs" aria-label="清空搜索" onFocus={() => setDismissed(true)} onClick={() => {
              field.current?.focus()
              setInput('')
              setDismissed(false)
            }}><X aria-hidden="true" /></InputGroupButton>
              : <Kbd>/</Kbd>}
          </InputGroupAddon>
        </ComboboxInput>
        <ComboboxContent ref={panel}>
          <ComboboxList aria-label="搜索建议">
            {(group: SearchGroup, index: number) => (
              <ComboboxGroup key={group.value} items={group.items}>
                {index > 0 && <ComboboxSeparator />}
                <ComboboxLabel>{group.value}</ComboboxLabel>
                <ComboboxCollection>
                  {(option: SearchOption) => (
                    <ComboboxItem key={`${option.action}:${option.value}`} value={option}>
                      {option.action === 'history' && <Clock3 aria-hidden="true" />}
                      {option.action === 'suggestion' && <Search aria-hidden="true" />}
                      {option.action === 'clear' && <Trash2 aria-hidden="true" />}
                      {option.rank && <span aria-hidden="true" className="w-5 text-center tabular-nums">{option.rank}</span>}
                      <span className="truncate">{option.label}</span>
                      {option.rank && option.rank <= 3 && <TrendingUp aria-hidden="true" className="ml-auto" />}
                    </ComboboxItem>
                  )}
                </ComboboxCollection>
              </ComboboxGroup>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {/* The combobox adds a form input for its selected value. */}
      <Button type="submit" hidden>搜索</Button>
    </form>
  )
}
