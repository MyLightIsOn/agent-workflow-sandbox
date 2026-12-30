import { Check } from 'lucide-react'

/*
 * Three small looping diagrams, one per way of testing a workflow.
 * Motion is CSS only (see app/about/about.css) and stops under
 * prefers-reduced-motion, where each diagram shows its finished state.
 */

const delay = (ms: number) => ({ animationDelay: `${ms}ms` })

function Lane({ model, widths, start, preferred }: { model: string; widths: number[]; start: number; preferred?: boolean }) {
  return (
    <div className="about-mini__card flex-1">
      <p className="about-mono truncate text-[9.5px] text-muted-foreground">{model}</p>
      <div className="mt-2 space-y-1.5">
        {widths.map((width, i) => (
          <span key={i} className="about-skel" style={{ width: `${width}%`, ...delay(start + i * 320) }} />
        ))}
      </div>
      <span className="about-pill mt-2.5" data-on={preferred || undefined} style={delay(start + 2600)}>
        Preferred
      </span>
    </div>
  )
}

export function CompareDiagram() {
  return (
    <div className="about-mini" aria-hidden>
      <div className="flex h-full items-stretch gap-2.5">
        <Lane model="openai/gpt-6-luna" widths={[92, 78, 85, 40]} start={0} />
        <Lane model="anthropic/claude-haiku-5-5" widths={[88, 95, 62, 74]} start={250} preferred />
      </div>
    </div>
  )
}

const RULES = ['contains "refund"', 'valid JSON', 'under 600 characters']

export function ScoreDiagram() {
  return (
    <div className="about-mini" aria-hidden>
      <div className="flex h-full items-center gap-3">
        <div className="about-mini__card w-[38%]">
          <p className="about-mono text-[9.5px] text-muted-foreground">output</p>
          <div className="mt-2 space-y-1.5">
            {[90, 70, 82].map((width, i) => (
              <span key={i} className="about-skel about-skel--still" style={{ width: `${width}%` }} />
            ))}
          </div>
        </div>
        <div className="flex-1 space-y-1.5">
          {RULES.map((rule, i) => (
            <div key={rule} className="about-rule">
              <span className="about-rule__check" style={delay(600 + i * 700)}>
                <Check className="size-2.5" strokeWidth={3} />
              </span>
              <span className="about-mono truncate text-[10px] text-foreground/80">{rule}</span>
            </div>
          ))}
          <div className="flex gap-1.5 pt-1">
            <span className="about-pill about-pill--pass" data-on style={delay(2900)}>Pass</span>
            <span className="about-pill" data-on style={delay(3400)}>Judge 4 / 5</span>
          </div>
        </div>
      </div>
    </div>
  )
}

const ROWS = [
  ['Refund for a late order', '$0.0021'],
  ['Change a billing email', '$0.0018'],
  ['Cancel inside the trial', '$0.0024'],
  ['Invoice in another currency', '$0.0019'],
]

export function BatchDiagram() {
  return (
    <div className="about-mini" aria-hidden>
      <div className="about-mini__card h-full !p-0">
        <div className="flex items-center justify-between border-b border-border px-2.5 py-1.5">
          <span className="about-mono text-[9.5px] text-muted-foreground">tickets.csv</span>
          <span className="about-progress"><span className="about-progress__bar" /></span>
        </div>
        {ROWS.map(([text, cost], i) => (
          <div key={text} className="about-row">
            <span className="about-row__dot" style={delay(400 + i * 900)} />
            <span className="truncate text-[10.5px] text-foreground/80">{text}</span>
            <span className="about-mono about-row__cost ml-auto text-[9.5px]" style={delay(400 + i * 900)}>{cost}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
