'use client'

import { redirect } from 'next/navigation'
import { parseAsString, useQueryStates } from 'nuqs'
import type { ReactNode } from 'react'

export function RequireQuery({ names, children }: { names: string[]; children: ReactNode }) {
  const [query] = useQueryStates(Object.fromEntries(names.map((name) => [name, parseAsString])))
  if (!names.every((name) => query[name]?.trim())) redirect('/wyy/403')
  return children
}
