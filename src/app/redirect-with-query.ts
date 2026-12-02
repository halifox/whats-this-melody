import { redirect } from 'next/navigation'

export type PageQuery = Promise<Record<string, string | string[] | undefined>>

export async function redirectWithQuery(path: string, searchParams: PageQuery): Promise<never> {
  const query = new URLSearchParams()
  for (const [name, values] of Object.entries(await searchParams)) {
    for (const value of typeof values === 'string' ? [values] : values ?? []) query.append(name, value)
  }
  redirect(query.size ? `${path}?${query}` : path)
}
