'use client'

import { redirect, useSearchParams } from 'next/navigation'
import type { ReactNode } from 'react'

export function RequireQuery({ names, children }: { names: string[]; children: ReactNode }) {
  const query = useSearchParams()
  if (!names.every((name) => query.get(name)?.trim())) redirect('/403')
  return children
}
