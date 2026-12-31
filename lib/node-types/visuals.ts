import {
  Bot,
  Database,
  FileText,
  Flag,
  Gauge,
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
export type NodeShape = 'pentagon' | 'square' | 'diamond' | 'circle';

/** The canvas tells groups apart by shape and types apart by icon; nodes carry no colour of their own. */
export const GROUP_SHAPE: Record<NodeGroup, NodeShape> = {
  Inputs: 'pentagon',
  Processing: 'square',
  'Control flow': 'diamond',
  Output: 'circle',
};

export interface NodeVisual {
  icon: LucideIcon;
  /** Type name, shown in the palette, properties header and template badges */
  label: string;
  group: NodeGroup;
  /** Outline on the canvas: one shape per group */
  shape: NodeShape;
  /** One line for the palette tooltip */
  description: string;
}

type NodeVisualEntry = Omit<NodeVisual, 'shape'>;

const ENTRIES: Record<string, NodeVisualEntry> = {
  prompt: { icon: MessageSquareText, label: 'Prompt', group: 'Inputs', description: 'Starting text or instructions' },
  document: { icon: FileText, label: 'Document', group: 'Inputs', description: 'Upload a PDF, text or code file' },
  agent: { icon: Bot, label: 'Agent', group: 'Processing', description: 'Run a prompt on an LLM' },
  tool: { icon: Wrench, label: 'Tool', group: 'Processing', description: 'Web search, HTTP, code or database' },
  chunker: { icon: Scissors, label: 'Chunker', group: 'Processing', description: 'Split text into chunks' },
  score: { icon: Gauge, label: 'Score', group: 'Processing', description: 'Grade text by rules or a rubric' },
  router: { icon: GitFork, label: 'Router', group: 'Control flow', description: 'Branch on keywords, sentiment, a judge or JSON' },
  loop: { icon: Repeat, label: 'Loop', group: 'Control flow', description: 'Repeat a section until a condition is met' },
  memory: { icon: Database, label: 'Memory', group: 'Control flow', description: 'Read or write named values' },
  'human-review': { icon: UserCheck, label: 'Human Review', group: 'Control flow', description: 'Pause for a person to approve or edit' },
  result: { icon: Flag, label: 'Result', group: 'Output', description: 'Show the final output' },
};

/** Icon, shape and grouping for each node type: one source for canvas, palette and badges. */
export const NODE_VISUALS: Record<string, NodeVisual> = Object.fromEntries(
  Object.entries(ENTRIES).map(([type, entry]) => [type, { ...entry, shape: GROUP_SHAPE[entry.group] }]),
);

const FALLBACK: NodeVisual = {
  icon: Box,
  label: 'Node',
  group: 'Processing',
  shape: 'square',
  description: '',
};

export function getNodeVisual(type: string | undefined): NodeVisual {
  return (type && NODE_VISUALS[type]) || { ...FALLBACK, label: type ?? FALLBACK.label };
}

export const NODE_GROUPS: NodeGroup[] = ['Inputs', 'Processing', 'Control flow', 'Output'];
