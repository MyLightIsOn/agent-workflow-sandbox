import { describe, expect, it } from "vitest";
import { cleanProcessOutput, formatExitError, stripCodeFence } from "@/lib/tools/code-exec/prepare";

describe("stripCodeFence", () => {
  it("leaves bare code alone", () => {
    expect(stripCodeFence("  console.log(1);\n")).toBe("console.log(1);");
  });

  it("strips a fence with a language tag", () => {
    expect(stripCodeFence("```javascript\nconsole.log(1);\nconsole.log(2);\n```")).toBe(
      "console.log(1);\nconsole.log(2);",
    );
  });

  it("strips a fence without a language tag, and a tilde fence", () => {
    expect(stripCodeFence("```\nconsole.log(1);\n```\n")).toBe("console.log(1);");
    expect(stripCodeFence("~~~js\nconsole.log(1);\n~~~")).toBe("console.log(1);");
  });

  it("handles an empty block and keeps backticks inside the code", () => {
    expect(stripCodeFence("```js\n```")).toBe("");
    expect(stripCodeFence("```js\nconst s = `a${1}`;\n```")).toBe("const s = `a${1}`;");
  });

  it("does not touch text that is not one fenced block", () => {
    const two = "```js\na();\n```\ntext\n```js\nb();\n```";
    expect(stripCodeFence(two)).toBe(two);
    const template = "const s = `x`;";
    expect(stripCodeFence(template)).toBe(template);
  });
});

describe("cleanProcessOutput", () => {
  it("normalises line endings and strips ANSI colours", () => {
    expect(cleanProcessOutput("0\r\n1\r\n\x1B[33m2\x1B[39m\r\n")).toBe("0\n1\n2\n");
  });
});

describe("formatExitError", () => {
  it("includes the process output", () => {
    const message = formatExitError(1, "index.js:1\nconst = 1;\nSyntaxError: Unexpected token '='\n");
    expect(message).toContain("Process exited with code 1");
    expect(message).toContain("SyntaxError: Unexpected token '='");
  });

  it("is only the exit code when nothing was printed", () => {
    expect(formatExitError(2, "\n")).toBe("Process exited with code 2");
  });

  it("keeps only the last lines of long output", () => {
    const output = Array.from({ length: 50 }, (_, i) => `line ${i}`).join("\n");
    const message = formatExitError(1, output);
    expect(message).toContain("line 49");
    expect(message).not.toContain("line 29\n");
    expect(message).toContain("…\nline 30");
  });
});
