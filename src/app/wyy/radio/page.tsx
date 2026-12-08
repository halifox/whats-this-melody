export const metadata = { title: '播客详情' }

import { RequireQuery } from '@/app/wyy/require-query'
import { RadioPage } from '@/features/media/radio'

export default function Page() {
  return <RequireQuery names={['id']}><RadioPage /></RequireQuery>
}
