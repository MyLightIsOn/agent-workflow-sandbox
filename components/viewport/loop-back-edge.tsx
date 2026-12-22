'use client';
import React from 'react';
import { BaseEdge } from '@xyflow/react';
import type { EdgeProps } from '@xyflow/react';

/** How far the edge travels past each handle before turning */
const STUB = 22;
/** How far above the higher of the two nodes the edge runs */
const CLEARANCE = 78;
const RADIUS = 10;

/**
 * The edge that returns from the end of a loop body to the loop node.
 *
 * Outputs are on the right of a node and inputs on the left, and the loop sits
 * to the left of its body, so this edge has to travel backwards. The stock edge
 * types draw that as a line hidden behind the nodes; this one goes up and over.
 */
export function LoopBackEdge({ sourceX, sourceY, targetX, targetY, style, markerEnd }: EdgeProps) {
  const right = sourceX + STUB;
  const left = targetX - STUB;
  const top = Math.min(sourceY, targetY) - CLEARANCE;
  const r = RADIUS;

  const path = [
    `M ${sourceX},${sourceY}`,
    `H ${right - r}`,
    `Q ${right},${sourceY} ${right},${sourceY - r}`,
    `V ${top + r}`,
    `Q ${right},${top} ${right - r},${top}`,
    `H ${left + r}`,
    `Q ${left},${top} ${left},${top + r}`,
    `V ${targetY - r}`,
    `Q ${left},${targetY} ${left + r},${targetY}`,
    `H ${targetX}`,
  ].join(' ');

  return <BaseEdge path={path} style={style} markerEnd={markerEnd} />;
}
