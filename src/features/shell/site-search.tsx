import { useQuery } from '@tanstack/react-query'
import { Clock3, Search, TrendingUp, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useRouter, usePathname, useSearchParams } from "next/navigation"
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { usePreferences } from '@/features/settings/preferences'
import { neteaseAxios as axios } from '@/lib/browser-http'

const historyKey = 'music.search-history'
const limit = 30

function getHistory(): string[] {
  try {
    const history = JSON.parse(localStorage.getItem(historyKey) ?? '[]')
    return Array.isArray(history) ? history.filter((term): term is string => typeof term === 'string').slice(0, limit) : []
  } catch {
    return []
  }
}

function saveHistory(history: string[]) {
  try { localStorage.setItem(historyKey, JSON.stringify(history)) } catch { /* storage is optional */ }
}

export function SiteSearch() {
  const preferences = usePreferences()
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const router = useRouter()
  const keyword = pathname.startsWith('/search') ? new URLSearchParams(search).get('keyword') ?? '' : ''
  const syncKey = preferences.searchInputBehavior === 'sync' ? `${pathname}?${search}` : null
  const [draft, setDraft] = useState({ value: keyword, syncKey })
  const input = syncKey !== null && draft.syncKey !== syncKey ? keyword : draft.value
  const setInput = (value: string) => setDraft({ value, syncKey })
  const [focused, setFocused] = useState(false)
  const [history, setHistory] = useState(getHistory)
  const [debounced, setDebounced] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const typed = input.trim()

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebounced(typed), 250)
    return () => window.clearTimeout(timeout)
  }, [typed])

  const defaultSearch = useQuery({
    queryKey: ['search-default', preferences.realIP, preferences.useRealIP],
    queryFn: ({ signal }) => axios.get<{ data?: { showKeyword?: string; realkeyword?: string } }>('/search/default', { signal }).then(({ data }) => data),
    enabled: preferences.enableSearchKeyword,
    staleTime: 60_000,
    retry: false,
  })
  const defaultKeyword = preferences.enableSearchKeyword ? defaultSearch.data?.data : undefined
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

  function submit(value: string) {
    const term = value.trim()
    if (!term) return
    const next = [term, ...history.filter((item) => item !== term)].slice(0, limit)
    setHistory(next)
    saveHistory(next)
    setFocused(false)
    field.current?.blur()
    setInput(preferences.searchInputBehavior === 'clear' ? '' : term)
    router.push(`/search/songs?${new URLSearchParams({ keyword: term })}`)
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit(typed || defaultKeyword?.realkeyword || '')
  }

  function onFocus() {
    if (preferences.searchInputBehavior === 'sync' && typed !== keyword) setInput(keyword)
    setFocused(true)
  }

  return (
    <form role="search" onSubmit={onSubmit} className="relative z-20 w-full min-w-0 sm:max-w-sm"
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return
        setFocused(false)
        if (preferences.searchInputBehavior === 'clear') setInput('')
        else if (preferences.searchInputBehavior === 'sync') setInput(keyword)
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
        <InputGroupInput
          ref={field} aria-label="搜索音乐" autoComplete="off" spellCheck={false} value={input}
          placeholder={defaultKeyword?.showKeyword || '搜索歌曲、歌手或播客'} data-shell-search
          onFocus={onFocus} onChange={(event) => setInput(event.currentTarget.value)}
        />
        <InputGroupAddon align="inline-end" className="hidden sm:flex">
          {input ? <Button type="button" variant="ghost" size="icon-xs" aria-label="清空搜索" onClick={() => { setInput(''); field.current?.focus() }}><X /></Button>
            : <kbd className="rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">/</kbd>}
        </InputGroupAddon>
      </InputGroup>
      {showPanel && (
        <div className="absolute inset-x-0 top-[calc(100%+0.5rem)] max-h-[65dvh] overflow-y-auto rounded-2xl border bg-popover p-2 text-popover-foreground shadow-xl shadow-black/10">
          {typed ? suggestionTerms.map(({ keyword: term }) => (
            <Button type="button" variant="ghost" className="w-full justify-start" key={term} onClick={() => submit(term)}><Search />{term}</Button>
          )) : <>
            {showsHistory && <>
              <div className="flex items-center justify-between px-2 py-1">
                <span className="text-xs font-semibold text-muted-foreground">最近搜索</span>
                <Button type="button" variant="ghost" size="xs" onClick={() => { setHistory([]); saveHistory([]) }}>清除</Button>
              </div>
              <div className="flex flex-wrap gap-1 px-2 pb-2">
                {history.map((term) => <Button key={term} type="button" variant="secondary" size="sm" className="max-w-full" onClick={() => submit(term)}><Clock3 /><span className="truncate">{term}</span></Button>)}
              </div>
            </>}
            {hotTerms.length > 0 && <>
              <div className="px-2 py-2 text-xs font-semibold text-muted-foreground">热搜榜</div>
              {hotTerms.map(({ searchWord }, index) => (
                <Button type="button" variant="ghost" key={searchWord} className="w-full justify-start" onClick={() => submit(searchWord)}>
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
