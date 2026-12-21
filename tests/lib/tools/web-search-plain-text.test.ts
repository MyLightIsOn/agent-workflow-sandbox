import { describe, expect, it } from "vitest";
import { htmlToPlainText } from "@/lib/tools/web-search/plain-text";
import { formatResults } from "@/lib/tools/web-search/brave";

describe("htmlToPlainText", () => {
  it("strips tags", () => {
    expect(htmlToPlainText("In October, <strong>Quantum</strong> Circuits announced a…")).toBe(
      "In October, Quantum Circuits announced a…",
    );
  });

  it("decodes named and numeric entities", () => {
    expect(htmlToPlainText("Q&amp;A &#39;quoted&#x27; &quot;x&quot; a&nbsp;b &unknown;")).toBe(
      `Q&A 'quoted' "x" a b &unknown;`,
    );
  });

  it("keeps comparisons and escaped markup as text", () => {
    expect(htmlToPlainText("a < b and c > d")).toBe("a < b and c > d");
    expect(htmlToPlainText("use &lt;b&gt; for bold")).toBe("use <b> for bold");
  });
});

describe("formatResults", () => {
  it("cleans titles and snippets", () => {
    const out = formatResults([
      { title: "<strong>Quantum</strong> news", url: "https://example.com", snippet: "R&amp;D <strong>update</strong>" },
    ]);
    expect(out).toBe("1. [Quantum news](https://example.com)\n   R&D update");
  });
});
