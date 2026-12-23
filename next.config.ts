import type { NextConfig } from "next";
import { demoBuildProblems } from "./lib/demo-build-check";

// A public demo with a provider key in its bundle hands that key to every visitor
const leaked = demoBuildProblems(process.env);
if (leaked.length > 0) {
  throw new Error(
    `NEXT_PUBLIC_DEMO is set, so this build is the public demo, but ${leaked.join(', ')} ` +
    `${leaked.length === 1 ? 'is' : 'are'} set too and would be readable by every visitor. Remove ${leaked.length === 1 ? 'it' : 'them'} from this environment.`,
  );
}

const nextConfig: NextConfig = {
  serverExternalPackages: ['better-sqlite3'],
  // Bottom-left (the default) sits on top of the last line of the console
  devIndicators: { position: 'bottom-right' },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
