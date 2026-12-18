'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const LINKS = [
  { href: '/', label: 'Editor' },
  { href: '/history', label: 'History' },
  { href: '/templates', label: 'Templates' },
]

export function Nav() {
  const pathname = usePathname()

  return (
    <nav className="flex items-center gap-6 px-4 h-10 border-b border-gray-200 bg-white text-sm">
      <Link
        href="/"
        className="font-semibold text-gray-900 tracking-tight hover:text-indigo-600 transition-colors"
      >
        inference-sandbox
      </Link>
      <div className="flex items-center gap-4">
        {LINKS.map(({ href, label }) => {
          const active = href === '/' ? pathname === '/' : pathname?.startsWith(href)
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`transition-colors ${
                active ? 'text-indigo-600 font-medium' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
