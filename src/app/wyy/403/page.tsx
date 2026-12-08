import { StatusPage } from '@/app/status-page'

export const metadata = { title: '无法打开此页面' }

export default function Page() {
  return <StatusPage status={403} />
}
