// lib/tools/web-search/brave.ts
import type { Tool, ToolResult } from "../base";
import type { WebSearchConfig } from "@/types/tool";
import { htmlToPlainText } from "./plain-text";
import { isDemo } from "@/lib/demo";

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string;
}

export function formatResults(results: SearchResult[]): string {
  if (results.length === 0) return "No results found.";
  return results
    .map((r, i) => `${i + 1}. [${htmlToPlainText(r.title)}](${r.url})\n   ${htmlToPlainText(r.snippet)}${r.publishedDate ? `\n   Published: ${r.publishedDate}` : ""}`)
    .join("\n\n");
}

/** What a search returns in the demo, which has no search key: made up, and says so */
function sampleResults(query: string): ToolResult {
  const output = [
    `Sample results for "${query}". Web search is off in the demo, so these are made up.`,
    "",
    formatResults([
      { title: "Example result one", url: "https://example.com/one", snippet: `A placeholder for the first page a search for "${query}" would return.` },
      { title: "Example result two", url: "https://example.com/two", snippet: "A placeholder for the second result." },
      { title: "Example result three", url: "https://example.com/three", snippet: "A placeholder for the third result." },
    ]),
  ].join("\n");
  return { success: true, output, summary: "sample results (demo)", metadata: { resultCount: 3, query } };
}

export const braveSearchTool: Tool = {
  id: "web-search",
  name: "Web Search",
  category: "search",

  async execute(input: string, config: unknown): Promise<ToolResult> {
    const cfg = config as WebSearchConfig;
    const query = input.trim() || "general search";
    if (isDemo()) return sampleResults(query);

    try {
      const response = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          maxResults: cfg.maxResults ?? 5,
          includeDomains: cfg.includeDomains,
          excludeDomains: cfg.excludeDomains,
        }),
      });

      if (!response.ok) {
        const err = await response.json();
        return { success: false, output: "", error: err.error ?? `HTTP ${response.status}` };
      }

      const data = await response.json();
      const output = formatResults(data.results ?? []);
      const count = data.results?.length ?? 0;
      const shownQuery = query.length > 80 ? `${query.slice(0, 80)}…` : query;

      return {
        success: true,
        output,
        summary: `"${shownQuery}" → ${count} result${count === 1 ? '' : 's'}`,
        metadata: { resultCount: data.results?.length ?? 0, query },
      };
    } catch (err) {
      return { success: false, output: "", error: String(err) };
    }
  },
};
