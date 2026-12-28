import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { GUIDES, GUIDE_DIR, headingId, readGuide, resolveGuideHref } from '@/lib/docs/guides'

describe('user guide', () => {
  it('lists exactly the markdown files in docs/guide', () => {
    const files = readdirSync(GUIDE_DIR).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')).sort()
    expect(GUIDES.map((g) => g.slug).sort()).toEqual(files)
  })

  it.each(GUIDES.map((g) => [g.slug, g.title] as const))('%s starts with its title', async (slug, title) => {
    const source = await readGuide(slug)
    expect(source.split('\n')[0]).toBe(`# ${title}`)
  })

  it('has no dead links between guides or to headings', async () => {
    const headings = new Map<string, Set<string>>()
    const sources = new Map<string, string>()
    for (const { slug } of GUIDES) {
      const source = await readGuide(slug)
      sources.set(slug, source)
      headings.set(slug, new Set([...source.matchAll(/^#{1,3} (.+)$/gm)].map((m) => headingId(m[1]))))
    }
    const dead: string[] = []
    for (const [slug, source] of sources) {
      for (const [, href] of source.matchAll(/(?<!!\[[^\]]*)\]\(([^)\s]+)\)/g)) {
        if (/^https?:/.test(href)) continue
        const resolved = resolveGuideHref(href)
        const [page, anchor] = resolved.startsWith('#')
          ? [slug, resolved.slice(1)]
          : [resolved.replace(/^\/docs\//, '').split('#')[0], resolved.split('#')[1]]
        if (!headings.has(page) || (anchor && !headings.get(page)!.has(anchor))) dead.push(`${slug}: ${href}`)
      }
    }
    expect(dead).toEqual([])
  })
})

describe('guide images', () => {
  const images = async () => {
    const found: { slug: string; alt: string; src: string }[] = []
    for (const { slug } of GUIDES) {
      for (const [, alt, src] of (await readGuide(slug)).matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)) {
        found.push({ slug, alt, src })
      }
    }
    return found
  }

  it('are files in docs/guide/images, each with alt text', async () => {
    const bad = (await images()).filter(
      ({ alt, src }) => !alt.trim() || !/^images\/[a-z0-9-]+\.png$/.test(src) || !existsSync(path.join(GUIDE_DIR, src)),
    )
    expect(bad).toEqual([])
  })

  it('are all used by a page', async () => {
    const used = new Set((await images()).map(({ src }) => path.basename(src)))
    expect(readdirSync(path.join(GUIDE_DIR, 'images')).filter((f) => !used.has(f))).toEqual([])
  })
})

describe('resolveGuideHref', () => {
  it('points links between guide files at the docs pages', () => {
    expect(resolveGuideHref('nodes.md#memory')).toBe('/docs/nodes#memory')
    expect(resolveGuideHref('./compare.md')).toBe('/docs/compare')
  })

  it('leaves other links alone', () => {
    expect(resolveGuideHref('#memory')).toBe('#memory')
    expect(resolveGuideHref('https://example.com/a.md')).toBe('https://example.com/a.md')
    expect(resolveGuideHref('unknown.md')).toBe('unknown.md')
  })
})

describe('headingId', () => {
  it('matches GitHub anchors', () => {
    expect(headingId('Human Review')).toBe('human-review')
    expect(headingId('Code Gen + Execute')).toBe('code-gen--execute')
    expect(headingId('Research & Code Pipeline')).toBe('research--code-pipeline')
  })
})
