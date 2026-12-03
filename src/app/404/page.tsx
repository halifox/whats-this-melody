import { notFound } from 'next/navigation'

export const metadata = { title: '找不到此页面' }

export default function Page() {
  notFound()
}
