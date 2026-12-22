'use client';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Compact markdown for model output in a side panel. The user guide has its own
// renderer (components/docs/markdown.tsx), which reads guide files on the server.
const components: Components = {
  h1: ({ children }) => <h1 className="mt-3 text-[15px] font-semibold text-foreground first:mt-0">{children}</h1>,
  h2: ({ children }) => <h2 className="mt-3 text-sm font-semibold text-foreground first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-3 text-[13px] font-semibold text-foreground first:mt-0">{children}</h3>,
  // pre-wrap: a single line break in the text stays a line break
  p: ({ children }) => <p className="mt-2 whitespace-pre-wrap first:mt-0">{children}</p>,
  ul: ({ children }) => <ul className="mt-2 list-disc space-y-1 pl-4">{children}</ul>,
  ol: ({ children }) => <ol className="mt-2 list-decimal space-y-1 pl-4">{children}</ol>,
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer" className="text-primary underline-offset-2 hover:underline">{children}</a>
  ),
  hr: () => <hr className="my-3 border-border" />,
  code: ({ children }) => <code className="rounded bg-accent px-1 py-0.5 font-mono text-[11.5px] text-foreground">{children}</code>,
  pre: ({ children }) => (
    <pre className="mt-2 overflow-x-auto rounded-md border border-border bg-card p-2 text-[11.5px] [&_code]:bg-transparent [&_code]:p-0">{children}</pre>
  ),
  table: ({ children }) => (
    <div className="mt-2 overflow-x-auto rounded-md border border-border">
      <table className="w-full border-collapse text-left text-xs">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-card text-muted-foreground">{children}</thead>,
  th: ({ children }) => <th className="px-2 py-1.5 font-medium">{children}</th>,
  td: ({ children }) => <td className="border-t border-border px-2 py-1.5 align-top">{children}</td>,
};

/**
 * `variant="console"` keeps the console's own font, size and line colour, and
 * resets the pre-wrap it inherits there (it would turn the gaps between blocks
 * into blank lines).
 */
export function MarkdownOutput({ source, variant = 'panel' }: { source: string; variant?: 'panel' | 'console' }) {
  return (
    <div className={variant === 'console'
      ? 'whitespace-normal break-words py-0.5'
      : 'text-[13px] leading-relaxed text-foreground/85 break-words'}
    >
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {source}
      </ReactMarkdown>
    </div>
  );
}
