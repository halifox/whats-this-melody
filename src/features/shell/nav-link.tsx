import type { ComponentProps } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

type NavLinkProps = Omit<ComponentProps<typeof Link>, 'href' | 'className'> & {
  href: string
  end?: boolean
  className?: string | ((state: { isActive: boolean }) => string)
}

export function NavLink({ href, end, className, 'aria-current': ariaCurrent = 'page', ...props }: NavLinkProps) {
  const pathname = usePathname()
  const target = href.split(/[?#]/, 1)[0]
  const isActive = pathname === target || (!end && pathname.startsWith(`${target}/`))

  return <Link {...props} href={href} aria-current={isActive ? ariaCurrent : undefined}
    className={typeof className === 'function' ? className({ isActive }) : className} />
}
