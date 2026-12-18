import {
  Bot,
  Database,
  FileText,
  Flag,
  GitFork,
  MessageSquareText,
  Repeat,
  Scissors,
  UserCheck,
  Wrench,
  Box,
  type LucideIcon,
} from 'lucide-react';

export type NodeGroup = 'Inputs' | 'Processing' | 'Control flow' | 'Output';

export interface NodeVisual {
  icon: LucideIcon;
  /** CSS colour (a `--node-*` token from globals.css) */
  color: string;
  /** Type name shown under the node's own name */
  label: string;
  group: NodeGroup;
  /** One line for the palette tooltip */
  description: string;
}

/** Icon, hue and grouping for each node type: one source for canvas, palette and badges. */
export const NODE_VISUALS: Record<string, NodeVisual> = {
  prompt: { icon: MessageSquareText, color: 'var(--node-prompt)', label: 'Prompt', group: 'Inputs', description: 'Starting text or instructions' },
  document: { icon: FileText, color: 'var(--node-document)', label: 'Document', group: 'Inputs', description: 'Upload a PDF, text or code file' },
  agent: { icon: Bot, color: 'var(--node-agent)', label: 'Agent', group: 'Processing', description: 'Run a prompt on an LLM' },
  tool: { icon: Wrench, color: 'var(--node-tool)', label: 'Tool', group: 'Processing', description: 'Web search, HTTP, code or database' },
  chunker: { icon: Scissors, color: 'var(--node-chunker)', label: 'Chunker', group: 'Processing', description: 'Split text into chunks' },
  router: { icon: GitFork, color: 'var(--node-router)', label: 'Router', group: 'Control flow', description: 'Branch on keywords, sentiment, a judge or JSON' },
  loop: { icon: Repeat, color: 'var(--node-loop)', label: 'Loop', group: 'Control flow', description: 'Repeat a section until a condition is met' },
  memory: { icon: Database, color: 'var(--node-memory)', label: 'Memory', group: 'Control flow', description: 'Read or write named values' },
  'human-review': { icon: UserCheck, color: 'var(--node-human-review)', label: 'Human Review', group: 'Control flow', description: 'Pause for a person to approve or edit' },
  result: { icon: Flag, color: 'var(--node-result)', label: 'Result', group: 'Output', description: 'Show the final output' },
};

const FALLBACK: NodeVisual = {
  icon: Box,
  color: 'var(--muted-foreground)',
  label: 'Node',
  group: 'Processing',
  description: '',
};

export function getNodeVisual(type: string | undefined): NodeVisual {
  return (type && NODE_VISUALS[type]) || { ...FALLBACK, label: type ?? FALLBACK.label };
}

export const NODE_GROUPS: NodeGroup[] = ['Inputs', 'Processing', 'Control flow', 'Output'];
