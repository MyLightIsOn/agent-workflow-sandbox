import { ImageResponse } from 'next/og'

/*
 * The picture a link to /about shows when it is shared. It is drawn here and
 * written out at build time, so there is no image file to keep up to date.
 * The renderer knows no CSS variables or oklch, so these are the theme's
 * colours as hex.
 */

export const alt = 'agent-workflow-sandbox: build agent workflows and see how they behave'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const BACKGROUND = '#0d0f14'
const CARD = '#171a21'
const OUTLINE = '#3a3e49'
const EDGE = '#6b7080'
const TEXT = '#eef0f5'
const MUTED = '#9aa0b0'
const PRIMARY = '#5d9df7'
const SUCCESS = '#4fd6a0'
const RUNNING = '#a66bf2'

/** The hero's workflow, part of the way through a run */
function Workflow() {
  const done = { fill: CARD, stroke: SUCCESS, strokeWidth: 2.5 }
  const running = { fill: CARD, stroke: RUNNING, strokeWidth: 3.5, strokeDasharray: '9 7' }
  const idle = { fill: CARD, stroke: OUTLINE, strokeWidth: 2.5 }
  const edge = { fill: 'none', stroke: EDGE, strokeWidth: 2.5 }
  const flowing = { fill: 'none', stroke: RUNNING, strokeWidth: 3, strokeDasharray: '7 7' }
  return (
    <svg width="1040" height="260" viewBox="0 0 1040 260">
      <path d="M130 125 C175 125 175 50 220 50" {...edge} />
      <path d="M130 125 C175 125 175 200 220 200" {...edge} />
      <path d="M300 50 C360 50 360 125 420 125" {...flowing} />
      <path d="M300 200 C360 200 360 125 420 125" {...flowing} />
      <path d="M500 125 L600 125" {...edge} />
      <path d="M700 125 L900 125" {...edge} />
      <path d="M650 175 C650 210 700 210 750 210" {...edge} />
      <path d="M840 210 C870 210 870 125 900 125" {...edge} />

      <rect x="20" y="88" width="110" height="74" rx="37" {...done} />
      <rect x="220" y="10" width="80" height="80" rx="19" {...done} />
      <rect x="220" y="160" width="80" height="80" rx="19" {...done} />
      <rect x="420" y="85" width="80" height="80" rx="19" {...running} />
      <path d="M650 75 L700 125 L650 175 L600 125 Z" strokeLinejoin="round" {...idle} />
      <path d="M795 165 L840 210 L795 255 L750 210 Z" strokeLinejoin="round" {...idle} />
      <circle cx="940" cy="125" r="40" {...idle} />
    </svg>
  )
}

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 80px 56px',
          backgroundColor: BACKGROUND,
          backgroundImage: `radial-gradient(circle at 78% 70%, rgba(93, 157, 247, 0.22), rgba(13, 15, 20, 0) 55%)`,
          color: TEXT,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 24, letterSpacing: 4, color: MUTED }}>
            AGENT-WORKFLOW-SANDBOX
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 28, fontSize: 76, fontWeight: 700, lineHeight: 1.08, letterSpacing: -2.5 }}>
            <span>Build agent workflows.</span>
            <span style={{ color: PRIMARY }}>See how they behave.</span>
          </div>
        </div>
        <div style={{ display: 'flex' }}>
          <Workflow />
        </div>
      </div>
    ),
    size,
  )
}
