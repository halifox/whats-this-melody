export const metadata = { title: '播客分类' }

import { RequireQuery } from '@/app/wyy/require-query'
import { RadioTypePage } from '@/features/media/radio'

export default function Page() {
  return <RequireQuery names={['id', 'name']}><RadioTypePage /></RequireQuery>
}
