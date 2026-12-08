"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { wyyHref } from "@/lib/music-platform"
import { NavigationMenu, NavigationMenuItem, NavigationMenuLink, NavigationMenuList } from "@/components/ui/navigation-menu"

export function CatalogNavigation({ root, tabs, active, label = "内容分类", query, queryTab }: {
  root: string
  tabs: Readonly<Record<string, string>>
  active: string
  label?: string
  query?: URLSearchParams
  queryTab?: { name: string; defaultValue?: string }
}) {
  const pathname = usePathname() ?? "/"
  return (
    <NavigationMenu aria-label={label} className="max-w-full justify-start">
      <NavigationMenuList className="flex-wrap justify-start gap-1">
        {Object.entries(tabs).map(([key, title]) => {
          const params = new URLSearchParams(query)
          const path = queryTab ? root : `${root}/${key}`
          if (queryTab) {
            if (key === queryTab.defaultValue) params.delete(queryTab.name)
            else params.set(queryTab.name, key)
          }
          const href = params.size ? `${path}?${params}` : path
          const isActive = active === key

          return (
            <NavigationMenuItem key={key}>
              <NavigationMenuLink active={isActive} render={<Link href={wyyHref(href, pathname)} scroll={queryTab ? false : undefined} aria-current={isActive ? "page" : undefined} />}>
                {title}
              </NavigationMenuLink>
            </NavigationMenuItem>
          )
        })}
      </NavigationMenuList>
    </NavigationMenu>
  )
}
