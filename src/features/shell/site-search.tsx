import { useForm, useStore } from '@tanstack/react-form'
import { useQuery } from '@tanstack/react-query'
import { Clock3, Search, TrendingUp, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { createSerializer, parseAsString, useQueryState } from 'nuqs'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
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

export function SiteSearch() {
  const preferences = usePreferences()
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const router = useRouter()
  const [committedKeyword] = useQueryState('keyword', keywordParser)
  const keyword = pathname.startsWith('/search') ? committedKeyword : ''
  const syncKey = preferences.searchInputBehavior === 'sync' ? `${pathname}?${search}` : null
  const [focused, setFocused] = useState(false)
  const history = useSearchHistory((state) => state.history)
  const remember = useSearchHistory((state) => state.remember)
  const clearHistory = useSearchHistory((state) => state.clear)
  const [debounced, setDebounced] = useState('')
  const [initialKeyword] = useState(keyword)
  const field = useRef<HTMLInputElement>(null)

  const defaultSearch = useQuery({
    queryKey: ['search-default', preferences.realIP, preferences.useRealIP],
    queryFn: ({ signal }) => axios.get<{ data?: { showKeyword?: string; realkeyword?: string } }>('/search/default', { signal }).then(({ data }) => data),
    enabled: preferences.enableSearchKeyword,
    staleTime: 60_000,
    retry: false,
  })
  const defaultKeyword = preferences.enableSearchKeyword ? defaultSearch.data?.data : undefined
  const form = useForm({
    defaultValues: { keyword: initialKeyword },
    onSubmit: ({ value }) => {
      const term = value.keyword.trim() || defaultKeyword?.realkeyword?.trim()
      if (!term) return
      remember(term)
      setFocused(false)
      field.current?.blur()
      form.setFieldValue('keyword', preferences.searchInputBehavior === 'clear' ? '' : term)
      router.push(serializeSearch('/search/songs', { keyword: term }))
    },
  })
  const input = useStore(form.store, (state) => state.values.keyword)
  const typed = input.trim()

  useEffect(() => { void useSearchHistory.persist.rehydrate() }, [])

  useLayoutEffect(() => {
    if (syncKey !== null) form.setFieldValue('keyword', keyword)
  }, [form, keyword, syncKey])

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
  const showsHistory = preferences.showSearchHistory && history.length > 0
  const showPanel = focused && (typed ? suggestionTerms.length > 0 : showsHistory || hotTerms.length > 0)

  function selectTerm(term: string) {
    form.setFieldValue('keyword', term)
    void form.handleSubmit()
  }

  function onFocus() {
    if (preferences.searchInputBehavior === 'sync' && typed !== keyword) form.setFieldValue('keyword', keyword)
    setFocused(true)
  }

  return (
    <form role="search" onSubmit={(event) => { event.preventDefault(); void form.handleSubmit() }} className="relative z-20 w-full min-w-0 sm:max-w-sm"
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return
        setFocused(false)
        if (preferences.searchInputBehavior === 'clear') form.setFieldValue('keyword', '')
        else if (preferences.searchInputBehavior === 'sync') form.setFieldValue('keyword', keyword)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && focused) {
          event.stopPropagation()
          setFocused(false)
          field.current?.blur()
        }
      }}>
      <InputGroup className="h-10 rounded-full border-transparent bg-muted/80 px-1 focus-within:bg-background">
        <InputGroupAddon>
          <Search aria-hidden="true" className="size-4" />
        </InputGroupAddon>
        <form.Field name="keyword">
          {(keywordField) => (
            <InputGroupInput
              ref={field} aria-label="搜索音乐" autoComplete="off" spellCheck={false} value={keywordField.state.value}
              placeholder={defaultKeyword?.showKeyword || '搜索歌曲、歌手或播客'} data-shell-search
              onFocus={onFocus} onBlur={keywordField.handleBlur}
              onChange={(event) => keywordField.handleChange(event.currentTarget.value)}
            />
          )}
        </form.Field>
        <InputGroupAddon align="inline-end" className="hidden sm:flex">
          {input ? <Button type="button" variant="ghost" size="icon-xs" aria-label="清空搜索" onClick={() => { form.setFieldValue('keyword', ''); field.current?.focus() }}><X /></Button>
            : <kbd className="rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">/</kbd>}
        </InputGroupAddon>
      </InputGroup>
      {showPanel && (
        <div className="absolute inset-x-0 top-[calc(100%+0.5rem)] max-h-[65dvh] overflow-y-auto rounded-2xl border bg-popover p-2 text-popover-foreground shadow-xl shadow-black/10">
          {typed ? suggestionTerms.map(({ keyword: term }) => (
            <Button type="button" variant="ghost" className="w-full justify-start" key={term} onClick={() => selectTerm(term)}><Search />{term}</Button>
          )) : <>
            {showsHistory && <>
              <div className="flex items-center justify-between px-2 py-1">
                <span className="text-xs font-semibold text-muted-foreground">最近搜索</span>
                <Button type="button" variant="ghost" size="xs" onClick={clearHistory}>清除</Button>
              </div>
              <div className="flex flex-wrap gap-1 px-2 pb-2">
                {history.map((term) => <Button key={term} type="button" variant="secondary" size="sm" className="max-w-full" onClick={() => selectTerm(term)}><Clock3 /><span className="truncate">{term}</span></Button>)}
              </div>
            </>}
            {hotTerms.length > 0 && <>
              <div className="px-2 py-2 text-xs font-semibold text-muted-foreground">热搜榜</div>
              {hotTerms.map(({ searchWord }, index) => (
                <Button type="button" variant="ghost" key={searchWord} className="w-full justify-start" onClick={() => selectTerm(searchWord)}>
                  <span className="w-5 text-center text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                  <span className="truncate">{searchWord}</span>
                  {index < 3 && <TrendingUp className="ml-auto text-primary" />}
                </Button>
              ))}
            </>}
          </>}
        </div>
      )}
    </form>
  )
}
