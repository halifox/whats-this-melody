import { StatusPage } from '@/app/status-page'

export const metadata = { title: '页面加载失败' }

export default function Page() {
  return <StatusPage status={500} />
}
