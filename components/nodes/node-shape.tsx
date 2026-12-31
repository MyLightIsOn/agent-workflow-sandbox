import type { NodeShape } from '@/lib/node-types/visuals';

/** Canvas size of each shape, in px. Nodes are positioned by their centre, so sizes may differ. */
export const SHAPE_SIZE: Record<NodeShape, { w: number; h: number }> = {
  pentagon: { w: 88, h: 60 },
  square: { w: 64, h: 64 },
  diamond: { w: 76, h: 76 },
  circle: { w: 64, h: 64 },
};

/**
 * How far the icon sits from the centre of the shape's box, in px along x.
 * A pentagon that points right has its visual centre left of the box's.
 */
export const SHAPE_ICON_SHIFT: Record<NodeShape, number> = {
  pentagon: -7,
  square: 0,
  diamond: 0,
  circle: 0,
};

const INSET = 1.5;
const POLYGON_CORNER = 9;

type Point = [number, number];

function diamondPoints(w: number, h: number): Point[] {
  return [[w / 2, INSET], [w - INSET, h / 2], [w / 2, h - INSET], [INSET, h / 2]];
}

const PENTAGON_POINT = 24;

/** A box whose right side is a point: the direction the data flows */
function pentagonPoints(w: number, h: number): Point[] {
  const shoulder = w - INSET - PENTAGON_POINT;
  return [[INSET, INSET], [shoulder, INSET], [w - INSET, h / 2], [shoulder, h - INSET], [INSET, h - INSET]];
}

/** A polygon with softened corners, as one closed path */
function roundedPolygonPath(points: Point[]): string {
  const toward = (from: [number, number], to: [number, number]) => {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = Math.hypot(dx, dy);
    return [from[0] + (dx / length) * POLYGON_CORNER, from[1] + (dy / length) * POLYGON_CORNER];
  };
  return points.map((vertex, i) => {
    const before = toward(vertex, points[(i + points.length - 1) % points.length]);
    const after = toward(vertex, points[(i + 1) % points.length]);
    return `${i === 0 ? 'M' : 'L'}${before[0].toFixed(2)},${before[1].toFixed(2)} Q${vertex[0]},${vertex[1]} ${after[0].toFixed(2)},${after[1].toFixed(2)}`;
  }).join(' ') + ' Z';
}

/**
 * The length each outline is treated as having, close to its real one and a
 * whole number of dashes (12 long, see `.node-shape__running`), so the running dashes meet without a
 * short one where the path closes.
 */
const RUNNING_PATH_LENGTH: Record<NodeShape, number> = {
  pentagon: 252,
  square: 216,
  diamond: 192,
  circle: 192,
};

function Outline({ shape, className, dashed = false }: { shape: NodeShape; className: string; dashed?: boolean }) {
  const { w, h } = SHAPE_SIZE[shape];
  // The dashes are measured along the path, so they must not be re-measured in screen px
  const extra = dashed
    ? { pathLength: RUNNING_PATH_LENGTH[shape] }
    : { vectorEffect: 'non-scaling-stroke' as const };
  if (shape === 'diamond' || shape === 'pentagon') {
    const points = shape === 'diamond' ? diamondPoints(w, h) : pentagonPoints(w, h);
    return <path d={roundedPolygonPath(points)} className={className} {...extra} />;
  }
  const radius = shape === 'square' ? 15 : (h - INSET * 2) / 2; // a circle otherwise
  return (
    <rect
      x={INSET} y={INSET} width={w - INSET * 2} height={h - INSET * 2} rx={radius}
      className={className} {...extra}
    />
  );
}

/**
 * The outline of a node: one shape per palette group. `running` turns it into
 * dashes that travel around the shape: purple for an agent, yellow for any
 * other node, the same colours and motion as the marching ants on the edges
 * feeding it. The animation is in globals.css (`.node-shape__running`).
 */
export function NodeShapeSvg({ shape, scale = 1, running = false }: {
  shape: NodeShape;
  scale?: number;
  running?: false | 'agent' | 'other';
}) {
  const { w, h } = SHAPE_SIZE[shape];
  return (
    <svg
      width={w * scale} height={h * scale} viewBox={`0 0 ${w} ${h}`}
      className="node-shape block overflow-visible" aria-hidden
    >
      <Outline shape={shape} className="node-shape__outline" />
      {running && (
        <Outline
          shape={shape}
          className={`node-shape__running ${running === 'agent' ? 'node-shape__running--agent' : ''}`}
          dashed
        />
      )}
    </svg>
  );
}
