import { parseWorkflowJSON, type WorkflowJSON } from './parseWorkflow'

export type ImportResult =
  | { ok: true; workflow: WorkflowJSON; fileName: string }
  | { ok: false; error: string; fileName: string }

/**
 * Reads a workflow file chosen in a file input. Never throws and never shows
 * its own UI — the caller decides how to report a failure.
 */
export async function importJSON(file: File): Promise<ImportResult> {
  const fileName = file.name
  let text: string
  try {
    text = await file.text()
  } catch {
    return { ok: false, fileName, error: 'The file could not be read.' }
  }

  const workflow = parseWorkflowJSON(text)
  if (!workflow) {
    return { ok: false, fileName, error: 'It is not a workflow file (expected JSON with "nodes" and "edges").' }
  }
  if (workflow.nodes.length === 0) {
    return { ok: false, fileName, error: 'It does not contain any nodes.' }
  }
  // A file without a name is named after itself, not after whatever was open before
  const name = workflow.name ?? (fileName.replace(/\.json$/i, '').trim() || 'Untitled')
  return { ok: true, workflow: { ...workflow, name }, fileName }
}
