import type { ReactNode } from 'react'
import Link from 'next/link'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { headingId, resolveGuideHref } from '@/lib/docs/guides'

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (node && typeof node === 'object' && 'props' in node) {
    return textOf((node as { props: { children?: ReactNode } }).props.children)
  }
  return ''
}

const components: Components = {
  h1: ({ children }) => (
    <h1 className="text-2xl font-semibold tracking-tight text-foreground">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 id={headingId(textOf(children))} className="mt-10 scroll-mt-6 border-t border-border pt-6 text-lg font-semibold tracking-tight text-foreground">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 id={headingId(textOf(children))} className="mt-6 scroll-mt-6 text-[15px] font-semibold text-foreground">
      {children}
    </h3>
  ),
  p: ({ children }) => <p className="mt-3 text-[14px] leading-relaxed text-foreground/85">{children}</p>,
  ul: ({ children }) => <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-foreground/85">{children}</ul>,
  ol: ({ children }) => <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[14px] leading-relaxed text-foreground/85">{children}</ol>,
  // A note set apart from the text, such as what differs on the demo site
  blockquote: ({ children }) => (
    <blockquote className="mt-4 rounded-md border border-border bg-card px-3 pb-2.5 [&>p]:mt-2.5 [&>p]:text-[13px]">{children}</blockquote>
  ),
  // Guides name images relative to their own folder (`images/x.png`), which GitHub reads as a file
  // and the app as the /docs/images/x.png route
  img: ({ src, alt }) => {
    const url = typeof src === 'string' ? src : undefined
    // Shown at the column's width, so a screenshot opens full size on click
    return (
      <a href={url} target="_blank" rel="noreferrer" className="mt-4 block w-fit max-w-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={alt ?? ''} loading="lazy" className="h-auto max-h-[520px] w-auto max-w-full rounded-md border border-border" />
      </a>
    )
  },
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  a: ({ href = '', children }) => {
    const resolved = resolveGuideHref(href)
    const className = 'text-primary underline-offset-2 hover:underline'
    if (resolved.startsWith('/')) return <Link href={resolved} className={className}>{children}</Link>
    if (resolved.startsWith('#')) return <a href={resolved} className={className}>{children}</a>
    return <a href={resolved} target="_blank" rel="noreferrer" className={className}>{children}</a>
  },
  code: ({ children }) => (
    <code className="rounded bg-accent px-1 py-0.5 font-mono text-[12.5px] text-foreground">{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-card p-3 text-[12.5px] [&_code]:bg-transparent [&_code]:p-0">{children}</pre>
  ),
  table: ({ children }) => (
    <div className="mt-3 overflow-x-auto rounded-md border border-border">
      <table className="w-full border-collapse text-left text-[13px]">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-card text-muted-foreground">{children}</thead>,
  th: ({ children }) => <th className="px-3 py-2 font-medium">{children}</th>,
  td: ({ children }) => <td className="border-t border-border px-3 py-2 align-top leading-relaxed text-foreground/85">{children}</td>,
}

export function Markdown({ source }: { source: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
      {source}
    </ReactMarkdown>
  )
}
