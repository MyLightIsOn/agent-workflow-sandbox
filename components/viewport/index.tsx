'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flowingEdgeIds } from '@/lib/execution/flowing-edges';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  applyNodeChanges,
  applyEdgeChanges,
  addEdge,
  useReactFlow,
  MarkerType,
  Panel,
} from "@xyflow/react";
import type {
  Edge,
  Node,
  NodeChange,
  EdgeChange,
  Connection,
  NodeTypes,
} from "@xyflow/react";

import React from "react";
import Link from "next/link";
import { Database, Workflow } from "lucide-react";
// Register all built-in node types before calling getNodeTypesMap()
import '@/lib/node-types/built-in/index';
import { getNodeTypesMap } from '@/lib/node-types/registry';
import type { TypedNode } from "@/types";
import { LoopBackEdge } from "./loop-back-edge";
import { getDefaultModel } from "@/lib/providers/default-model";
import { defaultScoreData } from "@/lib/score/defaults";
import { detectMemoryConnections } from "@/lib/execution/memory-connections";
import { MemoryOverlay } from "./memory-overlay";
import { RunningStripesDefs } from "@/components/nodes/node-shape";
import type { RouterData } from "@/types/router";
import { useWorkflowStore } from "@/lib/store/workflow-store";

// Get the node types map from the registry (populated by built-in side-effect imports)
const nodeTypes = getNodeTypesMap();

const edgeTypes = { loopBack: LoopBackEdge };

// A node's position is its centre, so shapes of different sizes line up on one axis
const NODE_ORIGIN: [number, number] = [0.5, 0.5];

/** The name of the branch an edge leaves by: a router's route, or a loop's continue / exit */
function branchLabel(edge: Edge, source: TypedNode | undefined): string | undefined {
  if (!source || !edge.sourceHandle) return undefined;
  if (source.type === 'loop') {
    return edge.sourceHandle === 'continue' || edge.sourceHandle === 'exit' ? edge.sourceHandle : undefined;
  }
  if (source.type === 'router') {
    if (edge.sourceHandle === 'default') return 'default';
    const routes = (source.data as unknown as RouterData).routes ?? [];
    return routes.find(route => route.id === edge.sourceHandle)?.label;
  }
  return undefined;
}

// Never zoom in past 100%: a single small workflow should not fill the canvas
const FIT_VIEW_OPTIONS = { padding: 0.2, maxZoom: 1 };

function ViewPort() {
  const nodes = useWorkflowStore(s => s.nodes);
  const setNodes = useWorkflowStore(s => s.setNodes);
  const edges = useWorkflowStore(s => s.edges);
  const setEdges = useWorkflowStore(s => s.setEdges);
  const setSelectedId = useWorkflowStore(s => s.setSelectedId);

  const rf = useReactFlow();

  // Run Stats opens under the canvas and takes height from it; refit so the
  // workflow is not left behind the minimap and controls
  const statsShown = useWorkflowStore(s => s.statsOpen && s.runStats !== null);
  useEffect(() => {
    const timer = setTimeout(() => rf.fitView(FIT_VIEW_OPTIONS), 50);
    return () => clearTimeout(timer);
  }, [statsShown, rf]);
  const [showMemoryConnections, setShowMemoryConnections] = useState(false);
  // While a connection is being dragged, every input handle lights up (see .canvas--connecting)
  const [connecting, setConnecting] = useState(false);

  const memoryConnections = detectMemoryConnections(nodes);

  // Fit the view when a whole workflow arrives (template, import, restore), but
  // not when single nodes are dropped: those should stay under the cursor.
  const [fitOnMount] = useState(() => nodes.length > 0);
  const previousIds = useRef(new Set(nodes.map(n => n.id)));
  useEffect(() => {
    const previous = previousIds.current;
    previousIds.current = new Set(nodes.map(n => n.id));
    const replaced = nodes.length > 1 && !nodes.some(n => previous.has(n.id));
    if (!replaced) return;
    const frame = requestAnimationFrame(() => rf.fitView(FIT_VIEW_OPTIONS));
    return () => cancelAnimationFrame(frame);
  }, [nodes, rf]);

  // Branch names are drawn on the edges, since the node shapes have no room for
  // them. They are derived here, so they follow renames and are never saved.
  const labelledEdges = useMemo(() => {
    const byId = new Map(nodes.map(n => [n.id, n]));
    // Marching ants on the edges feeding a node while it runs: purple into an agent, yellow into anything else
    const flowing = flowingEdgeIds(nodes, edges);
    return edges.map(stored => {
      const flowClass = byId.get(stored.target)?.type === 'agent' ? 'edge--flowing edge--flowing-agent' : 'edge--flowing';
      const edge = flowing.has(stored.id) ? { ...stored, animated: true, className: flowClass } : stored;
      const source = byId.get(edge.source);
      const target = byId.get(edge.target);
      // An edge into a loop from a node on its right is the return from the
      // loop body: it is routed over the nodes instead of behind them
      if (source && target?.type === 'loop' && source.position.x > target.position.x) {
        return { ...edge, type: 'loopBack' };
      }
      const label = branchLabel(edge, source);
      // Drawn above other edges, so a loop's return edge does not strike through the label
      return label ? { ...edge, label, labelBgPadding: [5, 3] as [number, number], labelBgBorderRadius: 4, zIndex: 1 } : edge;
    });
  }, [nodes, edges]);

  const onNodesChange = useCallback(
    (changes: NodeChange[]) =>
      setNodes((nodesSnapshot) =>
        applyNodeChanges(changes, nodesSnapshot as Node[]) as TypedNode[]
      ),
    [setNodes],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) =>
      setEdges((edgesSnapshot) => applyEdgeChanges(changes, edgesSnapshot)),
    [setEdges],
  );
  const onConnect = useCallback(
    (params: Connection) =>
      setEdges((edgesSnapshot) =>
        addEdge(
          { ...params, markerEnd: { type: MarkerType.ArrowClosed } },
          edgesSnapshot,
        ),
      ),
    [setEdges],
  );

  const onSelectionChange = useCallback(
    ({ nodes: selectedNodes }: { nodes: TypedNode[] }) => {
      setSelectedId(selectedNodes?.[0]?.id || null);
    },
    [setSelectedId],
  );

  const onDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const data = event.dataTransfer.getData("application/reactflow");
      if (!data) return;
      const { type, meta } = JSON.parse(data) as {
        // Any registered node type; only these few are treated specially below
        type: string;
        meta?: string | object | null | undefined;
      };
      // screenToFlowPosition takes client coordinates and accounts for the
      // canvas offset itself. Positions are node centres, so this is the cursor.
      const position = rf.screenToFlowPosition({ x: event.clientX, y: event.clientY });
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const label =
        type === "agent"
          ? `Agent ${nodes.filter((n) => n.type === "agent").length + 1}`
          : type === "tool"
            ? `Tool ${nodes.filter((n) => n.type === "tool").length + 1}`
            : `Output`;
      const newNode: Node = {
        id,
        type,
        position,
        data: type === "agent" && typeof meta === "object"
          ? { model: getDefaultModel(), ...meta }
          // A Score node's judge starts on the same model as a new agent
          : type === "score"
            ? defaultScoreData(getDefaultModel())
            : meta || { name: label },
      } as Node;
      setNodes((nds) => nds.concat(newNode));
    },
    [nodes, rf, setNodes],
  );

  const onDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  return (
    <div className={`relative w-full h-full ${connecting ? "canvas--connecting" : ""}`}>
      <RunningStripesDefs />
      <ReactFlow
        nodes={nodes as Node[]}
        edges={labelledEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectStart={() => setConnecting(true)}
        onConnectEnd={() => setConnecting(false)}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onSelectionChange={onSelectionChange}
        nodeTypes={nodeTypes as NodeTypes}
        edgeTypes={edgeTypes}
        fitView={fitOnMount}
        fitViewOptions={FIT_VIEW_OPTIONS}
        nodeOrigin={NODE_ORIGIN}
        colorMode="dark"
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} />
        <MiniMap pannable zoomable nodeBorderRadius={20} style={{ width: 132, height: 88 }} />
        <Controls showInteractive={false} />
        <Panel position="top-right">
          <button
            onClick={() => setShowMemoryConnections((v) => !v)}
            aria-pressed={showMemoryConnections}
            className={`flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs shadow-lg shadow-black/30 transition-colors ${
              showMemoryConnections
                ? "border-primary/50 bg-primary/15 text-primary"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
            title="Toggle memory connection overlay"
          >
            <Database className="size-3" />
            {showMemoryConnections ? "Hide Memory" : "Show Memory"}
          </button>
        </Panel>
        <MemoryOverlay connections={memoryConnections} visible={showMemoryConnections} />
      </ReactFlow>

      {nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="max-w-xs text-center">
            <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-xl border border-dashed border-input text-muted-foreground">
              <Workflow className="size-5" />
            </div>
            <div className="text-sm font-medium text-foreground/90">Start building a workflow</div>
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
              Drag nodes in from the left and connect them, or{" "}
              <Link href="/templates" className="pointer-events-auto text-primary underline-offset-4 hover:underline">
                start from a template
              </Link>
              .
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default ViewPort;
