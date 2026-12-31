import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, Github } from 'lucide-react'
import { HeroFlow } from '@/components/about/hero-flow'
import { BatchDiagram, CompareDiagram, ScoreDiagram } from '@/components/about/mini-diagrams'
import { NodeGallery } from '@/components/about/node-gallery'
import { Reveal } from '@/components/about/reveal'
import { Screens } from '@/components/about/screens'
import { isDemo, REPO_URL } from '@/lib/demo'
import './about.css'

const DESCRIPTION =
  'A visual editor for building multi-agent AI workflows, running them, and testing how they behave across models and inputs.'

// The share image is app/about/opengraph-image.tsx, which Next adds to both sets of tags
export const metadata: Metadata = {
  title: 'About · agent-workflow-sandbox',
  description: DESCRIPTION,
  openGraph: {
    type: 'website',
    siteName: 'agent-workflow-sandbox',
    title: 'Build agent workflows. See how they behave.',
    description: DESCRIPTION,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Build agent workflows. See how they behave.',
    description: DESCRIPTION,
  },
}

const PROVIDERS = ['OpenAI', 'Anthropic', 'Google AI', 'Ollama', 'Any OpenAI-compatible endpoint']

const WAYS = [
  {
    diagram: <CompareDiagram />,
    title: 'Compare models side by side',
    text: 'Run one workflow against up to four models. Read the outputs next to each other with a word or sentence diff, then mark the one you prefer.',
  },
  {
    diagram: <ScoreDiagram />,
    title: 'Score every output',
    text: 'A Score node grades text by rules or by an LLM judge with a rubric, and passes the text on unchanged. The score is saved with the run.',
  },
  {
    diagram: <BatchDiagram />,
    title: 'Run it over a CSV',
    text: 'One run per row, up to 200 rows. You see a cost estimate before it starts and can export the results when it ends.',
  },
]

const BUILT = [
  {
    title: 'One run path',
    text: 'The Run button and the test suite drive the same runner, with the real executors and a fake model provider. Every built-in template runs in the tests.',
  },
  {
    title: 'Parallel by default',
    text: 'The runner works in waves. Nodes that do not depend on each other run at the same time, and routers and loops are resolved wave by wave.',
  },
  {
    title: 'Undo that ignores runs',
    text: 'Undo and autosave compare graphs without run state, so running a workflow never adds an undo step or a save.',
  },
  {
    title: 'A demo that cannot go live',
    text: 'The public demo refuses model calls below the UI: in the store, in the key lookup and in every API route. Hiding a button is never the only guard.',
  },
]

const STACK = ['Next.js 16', 'React 19', 'TypeScript', 'React Flow', 'Zustand', 'Tailwind CSS 4', 'SQLite', 'Vitest']

function Actions() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link
        href="/"
        className="group inline-flex h-10 items-center gap-2 rounded-md bg-primary px-5 text-[14px] font-medium text-primary-foreground shadow-[inset_0_1px_0_oklch(1_0_0/25%)] transition-colors hover:bg-primary/90"
      >
        Open the editor
        <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
      </Link>
      <a
        href={REPO_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex h-10 items-center gap-2 rounded-md border border-input px-5 text-[14px] font-medium text-foreground/90 transition-colors hover:bg-accent"
      >
        <Github className="size-4" />
        View on GitHub
      </a>
    </div>
  )
}

export default function AboutPage() {
  return (
    <main className="overflow-x-clip">
      {/* Sections fade in from a script; without one they must simply be there */}
      <noscript>
        <style>{'.about-reveal { opacity: 1; transform: none; }'}</style>
      </noscript>
      <section className="about-hero">
        <div className="mx-auto grid max-w-[1240px] items-center gap-12 px-6 pb-20 pt-16 lg:grid-cols-[minmax(0,6fr)_minmax(0,7fr)] lg:pt-24">
          <div>
            <p className="about-eyebrow mb-5">Visual editor for multi-agent AI</p>
            <h1 className="about-headline">
              Build agent workflows.
              <br />
              <span className="text-primary">See how they behave.</span>
            </h1>
            <p className="mt-6 max-w-md text-[16px] leading-relaxed text-muted-foreground">
              Drag nodes onto a canvas, connect them and press Run. Then compare models, score the outputs
              and run the same workflow over a spreadsheet of inputs.
            </p>
            <div className="mt-8">
              <Actions />
            </div>
            <p className="about-mono mt-5 text-[11.5px] text-muted-foreground/80">
              {isDemo()
                ? 'This demo runs in mock mode. No model is called.'
                : 'No API keys needed. Every agent can run in mock mode.'}
            </p>
          </div>
          <HeroFlow />
        </div>

        <div className="mx-auto max-w-[1240px] px-6 pb-12">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-6">
            <span className="about-eyebrow">Runs on</span>
            {PROVIDERS.map((name) => (
              <span key={name} className="text-[13px] text-foreground/75">{name}</span>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-border bg-card/50">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <Reveal>
            <p className="about-eyebrow mb-4">After it runs</p>
            <h2 className="about-h2 max-w-2xl">
              Three ways to find out <span className="text-primary">if it is any good.</span>
            </h2>
          </Reveal>
          <div className="mt-12 grid gap-8 md:grid-cols-3 md:gap-0 md:divide-x md:divide-border">
            {WAYS.map((way, i) => (
              <Reveal key={way.title} delay={i * 90} className="md:px-7 md:first:pl-0 md:last:pr-0">
                {way.diagram}
                <h3 className="mt-6 text-[16px] font-semibold tracking-tight">{way.title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{way.text}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-border">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <Reveal>
            <p className="about-eyebrow mb-4">Eleven node types</p>
            <h2 className="about-h2 max-w-2xl">
              Shape says the group. Icon says the type.{' '}
              <span className="text-primary">Colour only reports state.</span>
            </h2>
            <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
              Nodes on the canvas are monochrome, so a running workflow reads at a glance: purple dashes
              circling an agent that is thinking, yellow for anything else at work, green when it is done.
            </p>
          </Reveal>
          <Reveal className="mt-10">
            <NodeGallery />
          </Reveal>
        </div>
      </section>

      <section className="border-t border-border bg-card/50">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <Reveal>
            <p className="about-eyebrow mb-4">The app</p>
            <h2 className="about-h2">
              Look around <span className="text-primary">before you open it.</span>
            </h2>
          </Reveal>
          <Reveal className="mt-10">
            <Screens />
          </Reveal>
        </div>
      </section>

      <section className="border-t border-border">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <Reveal>
            <p className="about-eyebrow mb-4">How it is built</p>
            <h2 className="about-h2 max-w-2xl">
              More than 1,300 tests. <span className="text-primary">The same code path as the Run button.</span>
            </h2>
          </Reveal>
          <div className="mt-12 grid gap-x-10 gap-y-9 sm:grid-cols-2">
            {BUILT.map((item, i) => (
              <Reveal key={item.title} delay={(i % 2) * 90} className="border-l border-primary/40 pl-5">
                <h3 className="text-[15px] font-semibold tracking-tight">{item.title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{item.text}</p>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-12 flex flex-wrap items-center gap-2">
            {STACK.map((name) => (
              <span key={name} className="about-mono rounded-md border border-border bg-card px-2.5 py-1 text-[11.5px] text-foreground/80">
                {name}
              </span>
            ))}
            <a href={`${REPO_URL}/blob/main/CLAUDE.md`} target="_blank" rel="noreferrer" className="about-link ml-2 text-[13px]">
              Read the architecture notes
            </a>
          </Reveal>
        </div>
      </section>

      <section className="about-hero border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-6 py-24">
          <h2 className="about-h2">
            Load a template and <span className="text-primary">press Run.</span>
          </h2>
          <Actions />
          <p className="text-[13px] text-muted-foreground">
            Designed and built by Lawrence Moore. A personal project, open source under the licence in the repository.
          </p>
        </div>
      </section>
    </main>
  )
}
