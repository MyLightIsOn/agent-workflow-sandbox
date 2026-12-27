// lib/tools/code-exec/prepare.ts
// Pure helpers for the Run Code tool: what goes into the script file and what comes back out.

const FENCE = /^(`{3,}|~{3,})[^\n]*\n([\s\S]*?)\n?\1[ \t]*$/;

/**
 * Removes a markdown code fence that wraps the whole text, with or without a
 * language tag. Models often return fenced code even when told not to.
 * Text that is not one fenced block is returned trimmed and otherwise unchanged.
 */
export function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  const match = FENCE.exec(trimmed);
  if (!match) return trimmed;
  const [, fence, body] = match;
  // A fence line inside the body means there are several blocks; leave those alone.
  if (body.split("\n").some((line) => line.trimStart().startsWith(fence))) return trimmed;
  return body.trim();
}

/** Strips ANSI colour codes and turns terminal line endings (`\r\n`, `\r`) into `\n`. */
export function cleanProcessOutput(raw: string): string {
  return raw.replace(/\x1B\[[0-9;]*m/g, "").replace(/\r\n?/g, "\n");
}

const MAX_ERROR_LINES = 20;

/** Error message for a failed process: the exit code, then the last lines it printed. */
export function formatExitError(exitCode: number, output: string): string {
  const summary = `Process exited with code ${exitCode}`;
  const lines = output.trimEnd().split("\n");
  if (lines.length === 1 && lines[0].trim() === "") return summary;
  const tail = lines.slice(-MAX_ERROR_LINES);
  const prefix = lines.length > tail.length ? "…\n" : "";
  return `${summary}\n${prefix}${tail.join("\n")}`;
}
