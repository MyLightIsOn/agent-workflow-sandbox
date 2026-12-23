'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { isDemo } from '@/lib/demo'

const LINKS = [
  { href: '/', label: 'Editor' },
  { href: '/history', label: 'History' },
  { href: '/templates', label: 'Templates' },
  { href: '/docs', label: 'Docs' },
]

/** Three connected nodes: the app in one glyph */
function LogoMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
      <rect width="24" height="24" rx="6" className="fill-primary" />
      <path d="M8 8.5h3.5a2 2 0 0 1 2 2v3a2 2 0 0 0 2 2H16M8 8.5v7" fill="none" stroke="var(--primary-foreground)" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="8" cy="8.5" r="2" fill="var(--primary-foreground)" />
      <circle cx="8" cy="15.5" r="2" fill="var(--primary-foreground)" />
      <circle cx="16" cy="15.5" r="2" fill="var(--primary-foreground)" />
    </svg>
  )
}

export function Nav() {
  const pathname = usePathname()
  // The demo keeps no run history
  const links = isDemo() ? LINKS.filter(link => link.href !== '/history') : LINKS

  return (
    <nav className="flex h-12 shrink-0 items-center gap-8 border-b border-border bg-card px-4">
      <Link href="/" className="flex items-center gap-2.5">
        <LogoMark />
        <span className="text-[14px] font-semibold tracking-tight text-foreground">
          agent-workflow<span className="text-muted-foreground font-normal">-sandbox</span>
        </span>
      </Link>
      {isDemo() && (
        <span
          className="-ml-5 rounded-full bg-info/15 px-2 py-0.5 text-[11px] font-medium text-info"
          title="This is the public demo: agents run in mock mode and no model is called"
        >
          Demo
        </span>
      )}
      <div className="flex h-full items-center gap-1">
        {links.map(({ href, label }) => {
          const active = href === '/' ? pathname === '/' : pathname?.startsWith(href)
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`relative flex h-full items-center px-3 text-[13px] transition-colors ${
                active
                  ? 'text-foreground font-medium after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary'
                  : 'text-muted-foreground hover:text-foreground'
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
