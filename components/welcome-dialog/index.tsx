"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Columns2, Workflow, Zap, GitBranch, RefreshCw } from "lucide-react";

const STORAGE_KEY = "welcome_seen_v1";

const FEATURES = [
  { icon: Zap, text: "Run real LLM agents (OpenAI, Anthropic, Google), or use mock mode for free" },
  { icon: GitBranch, text: "Route between branches on keywords or an LLM judge" },
  { icon: RefreshCw, text: "Loop to refine output until a condition is met" },
  { icon: Columns2, text: "Compare models side by side, with run history and cost" },
];

export function WelcomeDialog() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && !localStorage.getItem(STORAGE_KEY)) {
      setOpen(true);
    }
  }, []);

  const dismiss = () => {
    localStorage.setItem(STORAGE_KEY, "1");
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) dismiss(); }}>
      <DialogContent className="w-[480px] max-w-lg">
        <div className="mb-4 flex size-10 items-center justify-center rounded-lg bg-primary/15 text-primary">
          <Workflow className="size-5" />
        </div>
        <DialogTitle className="text-lg font-semibold tracking-tight">
          Welcome to agent-workflow-sandbox
        </DialogTitle>

        <p className="mt-1.5 text-[13px] text-muted-foreground leading-relaxed">
          A visual editor for building and running multi-agent AI workflows.
          Connect prompts, documents, agents, routers and loops on a canvas, then watch them run.
        </p>

        <div className="my-5 grid grid-cols-2 gap-x-5 gap-y-4">
          {FEATURES.map(({ icon: Icon, text }) => (
            <div key={text} className="flex gap-2.5 items-start text-[13px] leading-snug text-foreground/85">
              <Icon className="size-4 text-primary mt-0.5 shrink-0" />
              <span>{text}</span>
            </div>
          ))}
        </div>

        <div className="rounded-md border border-border bg-background/60 px-3 py-2.5 text-[13px] leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">Get started:</span> open{" "}
          <span className="font-medium text-foreground">Templates</span>, load a pre-built workflow, then press{" "}
          <span className="font-medium text-foreground">Run</span>.
        </div>

        <Button onClick={dismiss} className="w-full mt-4" size="lg">
          Get Started
        </Button>
      </DialogContent>
    </Dialog>
  );
}
