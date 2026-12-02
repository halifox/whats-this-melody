import Link from "next/link"
import { NavigationMenu, NavigationMenuItem, NavigationMenuLink, NavigationMenuList } from "@/components/ui/navigation-menu"

export function CategoryNavigation({ label, sections }: {
  label: string
  sections: readonly { label: string; href: string; active: boolean }[]
}) {
  return (
    <NavigationMenu aria-label={label}>
      <NavigationMenuList className="flex-wrap justify-start">
        {sections.map(({ href, label, active }) => (
          <NavigationMenuItem key={href}>
            <NavigationMenuLink active={active} render={<Link href={href} />}>
              {label}
            </NavigationMenuLink>
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  )
}
