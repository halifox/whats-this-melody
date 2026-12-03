import { appName, pageTitles } from '@/lib/page-titles'

export const metadata = { title: `${pageTitles.home} | ${appName}` }

export { HomePage as default } from '@/features/catalog/home-page'
