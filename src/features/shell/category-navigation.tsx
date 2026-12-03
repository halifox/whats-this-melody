import Link from "next/link"
import { NavigationMenu, NavigationMenuItem, NavigationMenuLink, NavigationMenuList } from "@/components/ui/navigation-menu"

export function CategoryNavigation({ label, sections }: {
  label: string
  sections: readonly { label: string; href: string; active: boolean }[]
}) {
  return (
    <NavigationMenu aria-label={label} className="max-w-full justify-start">
      <NavigationMenuList className="flex-wrap justify-start gap-1">
        {sections.map(({ href, label, active }) => (
          <NavigationMenuItem key={href}>
            <NavigationMenuLink active={active} render={<Link href={href} aria-current={active ? "page" : undefined} />}>
              {label}
            </NavigationMenuLink>
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  )
}
