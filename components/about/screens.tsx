'use client'

import { useState } from 'react'

import { ABOUT_SCREENS } from '@/lib/about/screens'

/** A switch over the guide's screenshots; they are stacked in one frame and cross-fade */
export function Screens() {
  const [active, setActive] = useState(ABOUT_SCREENS[0].id)
  const current = ABOUT_SCREENS.find((s) => s.id === active)!

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="about-seg" role="group" aria-label="Screens of the app">
          {ABOUT_SCREENS.map((screen) => (
            <button
              key={screen.id}
              type="button"
              aria-pressed={active === screen.id}
              onClick={() => setActive(screen.id)}
            >
              {screen.label}
            </button>
          ))}
        </div>
        <p className="text-[13.5px] text-muted-foreground">{current.caption}</p>
      </div>
      <div className="about-shot about-shot--stack mt-6">
        {ABOUT_SCREENS.map((screen) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={screen.id}
            src={`/docs/images/${screen.file}`}
            alt={screen.alt}
            data-active={active === screen.id || undefined}
            aria-hidden={active !== screen.id}
            loading="lazy"
          />
        ))}
      </div>
    </div>
  )
}
