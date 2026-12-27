import { readFile } from 'node:fs/promises'
import path from 'node:path'

/** The user guide, in reading order. Each entry is a markdown file in docs/guide/. */
export const GUIDES = [
  { slug: 'canvas', title: 'Using the canvas' },
  { slug: 'nodes', title: 'Node types' },
  { slug: 'templates', title: 'Workflow templates' },
  { slug: 'compare', title: 'Compare Mode' },
  { slug: 'batch-runs', title: 'Batch runs' },
  { slug: 'history', title: 'Run history and stats' },
  { slug: 'api-keys', title: 'API keys' },
] as const

export type GuideSlug = (typeof GUIDES)[number]['slug']

export const GUIDE_DIR = path.join(process.cwd(), 'docs', 'guide')

export function isGuideSlug(slug: string): slug is GuideSlug {
  return GUIDES.some((g) => g.slug === slug)
}

export function readGuide(slug: GuideSlug): Promise<string> {
  return readFile(path.join(GUIDE_DIR, `${slug}.md`), 'utf8')
}

/** Heading text to anchor id, the same way GitHub does it, so `#memory` links work in both places. */
export function headingId(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s/g, '-')
}

/**
 * Guides link to each other by file (`nodes.md#memory`) so the links work on GitHub.
 * In the app the same link has to point at the page.
 */
export function resolveGuideHref(href: string): string {
  const match = /^(?:\.\/)?([a-z0-9-]+)\.md(#.*)?$/.exec(href)
  if (!match || !isGuideSlug(match[1])) return href
  return `/docs/${match[1]}${match[2] ?? ''}`
}
