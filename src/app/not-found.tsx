import { StatusPage } from '@/app/status-page'

export const metadata = { title: '找不到此页面' }

export default function NotFound() {
  return <StatusPage status={404} />
}
