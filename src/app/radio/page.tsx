import { RequireQuery } from '@/app/require-query'
import { RadioPage } from '@/features/media/radio'

export default function Page() {
  return <RequireQuery names={['id']}><RadioPage /></RequireQuery>
}
