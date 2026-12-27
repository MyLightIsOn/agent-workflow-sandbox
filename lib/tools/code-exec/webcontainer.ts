// lib/tools/code-exec/webcontainer.ts
import type { Tool, ToolResult } from "../base";
import type { CodeExecConfig } from "@/types/tool";
import { cleanProcessOutput, formatExitError, stripCodeFence } from "./prepare";

// Singleton instance - WebContainer can only be booted once per page
let bootPromise: Promise<import("@webcontainer/api").WebContainer> | null = null;

/**
 * The promise is stored before anything is awaited, so code nodes that start
 * together share one boot. A boot that fails is forgotten, to be tried again.
 */
function getWebContainer() {
  bootPromise ??= import("@webcontainer/api")
    .then(({ WebContainer }) => WebContainer.boot())
    .catch((err) => {
      bootPromise = null;
      throw err;
    });
  return bootPromise;
}

// Every call shares the sandbox's file system, so each needs its own file
let scriptCount = 0;

export const codeExecTool: Tool = {
  id: "code-exec",
  name: "Code Execution",
  category: "code",

  async execute(input: string, config: unknown): Promise<ToolResult> {
    const cfg = config as CodeExecConfig;

    // Models often wrap code in a markdown fence; Node cannot run that
    const code = stripCodeFence(cfg.code?.trim() || input);
    if (!code) {
      return { success: false, output: "", error: "No code to execute" };
    }

    const timeoutMs = (cfg.timeout ?? 10) * 1000;

    const script = `script-${++scriptCount}.js`;
    let wc: import("@webcontainer/api").WebContainer | undefined;

    try {
      wc = await getWebContainer();

      await wc.mount({ [script]: { file: { contents: code } } });

      const process = await wc.spawn("node", [script]);

      // Collect stdout chunks
      const chunks: string[] = [];
      const collectStream = process.output.pipeTo(
        new WritableStream({
          write(data) { chunks.push(data); },
        })
      );

      // Create timeout that also kills the process
      const timeoutPromise = new Promise<number>((_, reject) =>
        setTimeout(() => {
          process.kill();
          reject(new Error(`Timeout after ${cfg.timeout ?? 10}s`));
        }, timeoutMs)
      );

      // Race process exit against timeout
      const exitCode = await Promise.race([process.exit, timeoutPromise]);

      // Wait for stream to finish flushing after process exits
      await collectStream.catch(() => {}); // ignore stream errors

      // The process output is terminal-style: ANSI colours and \r\n line endings
      const stdout = cleanProcessOutput(chunks.join(""));

      if (exitCode !== 0) {
        return {
          success: false,
          output: stdout,
          error: formatExitError(exitCode, stdout),
          metadata: { exitCode },
        };
      }

      return {
        success: true,
        output: stdout || "(no output)",
        summary: "exit code 0",
        metadata: { exitCode: 0 },
      };
    } catch (err) {
      return { success: false, output: "", error: String(err) };
    } finally {
      // Tidying up must not turn a finished run into a failed one
      await wc?.fs.rm(script, { force: true }).catch(() => {});
    }
  },
};
