import React from "react";
import type { NodeProps } from "@xyflow/react";
import { Position, Handle } from "@xyflow/react";
import { ArrowRight } from "lucide-react";
import type { RouterData } from "@/types/router";
import {
  ACTIVE_HANDLE_STYLE, INPUT_HANDLE_STYLE, MUTED_HANDLE_STYLE, NodeBadge, NodeChrome, OUTPUT_HANDLE_STYLE,
} from "./node-chrome";

const STRATEGY_LABELS: Record<string, string> = {
  keyword: 'Keyword',
  sentiment: 'Sentiment',
  'llm-judge': 'LLM Judge',
  'json-field': 'JSON Field',
};

export const RouterNode: React.FC<NodeProps> = ({ data }) => {
  const routerData = data as unknown as RouterData;
  const routes = routerData.routes ?? [];
  const strategy = STRATEGY_LABELS[routerData.strategy] ?? routerData.strategy;

  return (
    <NodeChrome
      type="router"
      title={routerData.name || 'Router'}
      subtitle={strategy}
      badge={routerData.executedRoute ? <NodeBadge tone="primary">Routed</NodeBadge> : undefined}
      executionState={routerData.executionState}
      executionError={routerData.executionError}
      handles={
        <>
          <Handle type="target" position={Position.Left} id="input" style={{ ...INPUT_HANDLE_STYLE, top: '50%' }} />
          {/* One output per route, spread down the right side */}
          {routes.map((route, index) => (
            <Handle
              key={route.id}
              type="source"
              position={Position.Right}
              id={route.id}
              style={{
                ...(routerData.executedRoute === route.id ? ACTIVE_HANDLE_STYLE : OUTPUT_HANDLE_STYLE),
                top: `${((index + 1) * 100) / (routes.length + 1)}%`,
              }}
            />
          ))}
          {routerData.defaultRoute && (
            <Handle type="source" position={Position.Bottom} id="default" style={{ ...MUTED_HANDLE_STYLE, left: '50%' }} />
          )}
        </>
      }
    >
      {routes.length > 0 ? (
        <div className="space-y-1">
          {routes.map((route) => {
            const isExecuted = routerData.executedRoute === route.id;
            return (
              <div
                key={route.id}
                className={`flex items-center gap-1.5 rounded px-2 py-1 text-[11px] ${
                  isExecuted ? 'bg-primary/15 text-primary font-medium' : 'bg-muted/60 text-muted-foreground'
                }`}
              >
                {isExecuted && <ArrowRight className="size-3 shrink-0" />}
                <span className="truncate">{route.label}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="text-muted-foreground/70 italic">No routes yet</div>
      )}
    </NodeChrome>
  );
};
