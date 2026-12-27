/** What a batch of this dataset over this workflow would do, and what stops it */

import type { Edge } from '@xyflow/react'
import type { TypedNode } from '@/types'
import { summarizeLive } from '@/lib/execution/live-summary'
import { getApiKey } from '@/lib/storage/api-keys'
import { modelCallMode } from '@/lib/store/workflow-store'
import { matchColumns, resultColumns } from './columns'
import { estimateBatch } from './estimate'
import type { Dataset } from './types'

export function planBatch(nodes: TypedNode[], edges: Edge[], dataset: Dataset) {
  const { mapping, ignored, problems } = matchColumns(dataset.columns, nodes)
  const liveIds = nodes.filter((n) => modelCallMode(n) === 'live').map((n) => n.id)
  const live = summarizeLive(nodes, (provider) => getApiKey(provider) !== '', liveIds)

  for (const provider of live.missingKeys) problems.push(`No API key for ${provider}. Add it in Settings.`)
  for (const provider of live.unknownProviders) problems.push(`No provider called ${provider}. Add it as an endpoint in Settings.`)

  return {
    mapping,
    ignored,
    problems,
    live,
    resultColumns: resultColumns(nodes),
    estimate: estimateBatch(nodes, edges, dataset, mapping),
    hasHttp: nodes.some((n) => n.type === 'tool' && (n.data as { kind?: string }).kind === 'http'),
  }
}
