import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Markdown } from '@/components/docs/markdown'
import { GUIDES, isGuideSlug, readGuide } from '@/lib/docs/guides'
import { isDemo } from '@/lib/demo'

type Props = { params: Promise<{ slug: string }> }

export const dynamicParams = false

export function generateStaticParams() {
  return GUIDES.map(({ slug }) => ({ slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const guide = GUIDES.find((g) => g.slug === slug)
  return { title: guide ? `${guide.title} · agent-workflow-sandbox` : 'Docs' }
}

export default async function GuidePage({ params }: Props) {
  const { slug } = await params
  if (!isGuideSlug(slug)) notFound()
  const source = await readGuide(slug)
  const index = GUIDES.findIndex((g) => g.slug === slug)
  const next = GUIDES[index + 1]

  return (
    <div className="mx-auto flex max-w-6xl gap-10 px-6 py-8">
      <aside className="w-48 shrink-0">
        <div className="sticky top-8">
          <h2 className="eyebrow mb-3">Guide</h2>
          <ul className="space-y-0.5">
            {GUIDES.map((g) => {
              const active = g.slug === slug
              return (
                <li key={g.slug}>
                  <Link
                    href={`/docs/${g.slug}`}
                    aria-current={active ? 'page' : undefined}
                    className={`block rounded-md px-2.5 py-1.5 text-[13px] transition-colors ${
                      active
                        ? 'bg-accent font-medium text-foreground'
                        : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
                    }`}
                  >
                    {g.title}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      </aside>
      <article className="min-w-0 max-w-3xl flex-1 pb-16">
        {isDemo() && (
          <p className="mb-6 rounded-md border border-info/30 bg-info/10 px-3 py-2.5 text-[13px] leading-relaxed text-foreground/90">
            <span className="font-medium text-foreground">You are on the demo site.</span> This guide describes the
            full app. Live models, Settings, Compare, run history and saved templates are not available here; see{' '}
            <Link href="/docs/canvas#the-demo-site" className="text-primary underline-offset-2 hover:underline">
              the demo site
            </Link>
            .
          </p>
        )}
        <Markdown source={source} />
        {next && (
          <p className="mt-12 border-t border-border pt-6 text-[13px] text-muted-foreground">
            Next:{' '}
            <Link href={`/docs/${next.slug}`} className="text-primary underline-offset-2 hover:underline">
              {next.title}
            </Link>
          </p>
        )}
      </article>
    </div>
  )
}
