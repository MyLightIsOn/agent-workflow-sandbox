import React from "react";
import type { NodeProps } from "@xyflow/react";
import { Position, Handle } from "@xyflow/react";
import type { RouterData } from "@/types/router";
import { ACTIVE_HANDLE_STYLE, INPUT_HANDLE_STYLE, MUTED_HANDLE_STYLE, NodeChrome, OUTPUT_HANDLE_STYLE } from "./node-chrome";

/**
 * Where route `index` of `count` leaves the diamond: spread down its two
 * right-hand edges, as percentages of the node box. The routes are named on
 * their edges (see the canvas), and on hover here.
 */
function routeHandlePosition(index: number, count: number): React.CSSProperties {
  const t = (index + 1) / (count + 1);
  return {
    top: `${t * 100}%`,
    left: `${50 + 50 * (1 - Math.abs(2 * t - 1))}%`,
    right: 'auto',
    transform: 'translate(-50%, -50%)',
  };
}

export const RouterNode: React.FC<NodeProps> = ({ data }) => {
  const routerData = data as unknown as RouterData;
  const routes = routerData.routes ?? [];
  const taken = routes.find(route => route.id === routerData.executedRoute);

  return (
    <NodeChrome
      type="router"
      title={routerData.name || 'Router'}
      meta={
        taken ? `→ ${taken.label}`
          : routerData.executedRoute === 'default' ? '→ default'
          : routes.length === 0 ? 'No routes yet'
          : undefined
      }
      // The default route leaves from the bottom, so the caption goes on top
      captionAbove={Boolean(routerData.defaultRoute)}
      executionState={routerData.executionState}
      executionError={routerData.executionError}
      handles={
        <>
          <Handle type="target" position={Position.Left} id="input" style={INPUT_HANDLE_STYLE} />
          {routes.map((route, index) => (
            <Handle
              key={route.id}
              type="source"
              position={Position.Right}
              id={route.id}
              title={route.label}
              style={{
                ...(routerData.executedRoute === route.id ? ACTIVE_HANDLE_STYLE : OUTPUT_HANDLE_STYLE),
                ...routeHandlePosition(index, routes.length),
              }}
            />
          ))}
          {routerData.defaultRoute && (
            <Handle type="source" position={Position.Bottom} id="default" title="default" style={MUTED_HANDLE_STYLE} />
          )}
        </>
      }
    />
  );
};
