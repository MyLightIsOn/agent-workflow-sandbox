import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ABOUT_SCREENS } from '@/lib/about/screens'
import { GUIDE_DIR } from '@/lib/docs/guides'

/** Width and height from a PNG's header */
function pngSize(file: string): { width: number; height: number } {
  const header = readFileSync(file).subarray(16, 24)
  return { width: header.readUInt32BE(0), height: header.readUInt32BE(4) }
}

describe('the screenshots on the About page', () => {
  it('are files in the guide, which /docs/images serves', () => {
    for (const screen of ABOUT_SCREENS) {
      expect(existsSync(path.join(GUIDE_DIR, 'images', screen.file)), screen.file).toBe(true)
    }
  })

  it('each have their own id, a label, a caption and alt text', () => {
    expect(new Set(ABOUT_SCREENS.map((s) => s.id)).size).toBe(ABOUT_SCREENS.length)
    for (const screen of ABOUT_SCREENS) {
      expect(screen.label).not.toBe('')
      expect(screen.caption).not.toBe('')
      expect(screen.alt).not.toBe('')
    }
  })

  // The frame is 2880 : 1704 and crops from the bottom and right. A much wider image would lose its sides.
  it('are no wider in shape than the frame they share', () => {
    for (const screen of ABOUT_SCREENS) {
      const { width, height } = pngSize(path.join(GUIDE_DIR, 'images', screen.file))
      expect(width / height, screen.file).toBeLessThanOrEqual(2880 / 1704 + 0.01)
    }
  })
})
