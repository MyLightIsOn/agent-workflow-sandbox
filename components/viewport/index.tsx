'use client';
import { useCallback, useEffect, useRef, useState } from "react";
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
import { detectMemoryConnections } from "@/lib/execution/memory-connections";
import { MemoryOverlay } from "./memory-overlay";
import { useWorkflowStore } from "@/lib/store/workflow-store";

// Get the node types map from the registry (populated by built-in side-effect imports)
const nodeTypes = getNodeTypesMap();

// Node cards are 240px wide with a ~48px header (see .node-card in globals.css)
const NODE_WIDTH = 240;
const NODE_HEADER_HEIGHT = 48;

// Never zoom in past 100%: a single small workflow should not fill the canvas
const FIT_VIEW_OPTIONS = { padding: 0.2, maxZoom: 1 };

function ViewPort() {
  const nodes = useWorkflowStore(s => s.nodes);
  const setNodes = useWorkflowStore(s => s.setNodes);
  const edges = useWorkflowStore(s => s.edges);
  const setEdges = useWorkflowStore(s => s.setEdges);
  const setSelectedId = useWorkflowStore(s => s.setSelectedId);

  const rf = useReactFlow();
  const [showMemoryConnections, setShowMemoryConnections] = useState(false);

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
        type: "agent" | "tool" | "result";
        meta?: string | object | null | undefined;
      };
      // screenToFlowPosition takes client coordinates and accounts for the
      // canvas offset itself. Centre the card's header under the cursor.
      const cursor = rf.screenToFlowPosition({ x: event.clientX, y: event.clientY });
      const position = { x: cursor.x - NODE_WIDTH / 2, y: cursor.y - NODE_HEADER_HEIGHT / 2 };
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
        data: meta || { name: label },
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
    <div className="relative w-full h-full">
      <ReactFlow
        nodes={nodes as Node[]}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onSelectionChange={onSelectionChange}
        nodeTypes={nodeTypes as NodeTypes}
        fitView={fitOnMount}
        fitViewOptions={FIT_VIEW_OPTIONS}
        colorMode="dark"
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} />
        <MiniMap pannable zoomable nodeBorderRadius={6} style={{ width: 132, height: 88 }} />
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
