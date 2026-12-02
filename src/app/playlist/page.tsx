import { RequireQuery } from '@/app/require-query'
import { PlaylistPage } from '@/features/catalog/catalog-details'

export default function Page() {
  return <RequireQuery names={['id']}><PlaylistPage /></RequireQuery>
}
