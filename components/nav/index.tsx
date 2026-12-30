'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'
import { isDemo } from '@/lib/demo'

const LINKS = [
  { href: '/', label: 'Editor' },
  { href: '/history', label: 'History' },
  { href: '/templates', label: 'Templates' },
  { href: '/docs', label: 'Docs' },
  { href: '/about', label: 'About' },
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
  // The menu that replaces the row of links on a narrow screen
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])
  // The demo keeps no run history
  const links = isDemo() ? LINKS.filter(link => link.href !== '/history') : LINKS

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname?.startsWith(href))

  return (
    <nav className="relative z-40 flex h-12 shrink-0 items-center gap-8 border-b border-border bg-card px-4">
      <Link href="/" onClick={() => setMenuOpen(false)} className="flex shrink-0 items-center gap-2.5">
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
      <div className="hidden h-full items-center gap-1 sm:flex">
        {links.map(({ href, label }) => {
          const active = isActive(href)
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
      <button
        type="button"
        className="-mr-1.5 ml-auto flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:hidden"
        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={menuOpen}
        aria-controls="nav-menu"
        onClick={() => setMenuOpen(open => !open)}
      >
        {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>
      {menuOpen && (
        <div
          id="nav-menu"
          className="absolute inset-x-0 top-full border-b border-border bg-card px-2 py-2 shadow-[0_16px_32px_oklch(0_0_0/45%)] sm:hidden"
        >
          {links.map(({ href, label }) => {
            const active = isActive(href)
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                onClick={() => setMenuOpen(false)}
                className={`flex h-11 items-center rounded-md px-3 text-[14px] transition-colors ${
                  active ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
                }`}
              >
                {label}
              </Link>
            )
          })}
        </div>
      )}
    </nav>
  )
}
