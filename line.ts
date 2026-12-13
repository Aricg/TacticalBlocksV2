import { attackRange } from "./geometry";
import type { Point, Unit } from "./sim";
import type { traceFront } from "./front";

// Freeze each sector when the order is given. Re-centering it after every
// step would let a moving opponent drag a whole rank down the line.
export type Sector = {
  origin: Point;
  forward: Point;
  front: Point;
  left: number;
  right: number;
  preferred: string;
  neighbors: string[];
};

function along(p: Point, origin: Point, axis: Point) {
  return (p.x - origin.x) * axis.x + (p.y - origin.y) * axis.y;
}
function across(p: Point, origin: Point, axis: Point) {
  return (p.y - origin.y) * axis.x - (p.x - origin.x) * axis.y;
}

// The two ends of the friendly rank give its orientation, even if rotated.
export function facing(allies: Unit[], clicked: Unit) {
  let span = 0;
  let axis = { x: 0, y: 0 };
  for (const a of allies)
    for (const b of allies) {
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > span) {
        axis = { x: dy / d, y: -dx / d };
        span = d;
      }
    }
  if (!span) {
    const dx = clicked.x - allies[0].x,
      dy = clicked.y - allies[0].y;
    const d = Math.hypot(dx, dy);
    return d ? { x: dx / d, y: dy / d } : { x: 1, y: 0 };
  }
  return axis;
}

export function sector(
  u: Unit,
  allies: Unit[],
  axis: Point,
  segments: ReturnType<typeof traceFront>,
  clicked: Unit,
): Sector {
  const origin = { x: u.x, y: u.y };
  // Intersect the rank's normal with the actual white contour. On a folded
  // front take the first crossing on the side indicated by the order.
  const sign = along(clicked, u, axis) < 0 ? -1 : 1;
  const forward = { x: axis.x * sign, y: axis.y * sign };
  let depth = Infinity;
  for (const [[x, y], [xx, yy]] of segments) {
    const a = across({ x, y }, u, forward),
      b = across({ x: xx, y: yy }, u, forward);
    if (a * b > 0 || a === b) continue;
    const t = a / (a - b);
    const d = along({ x: x + t * (xx - x), y: y + t * (yy - y) }, u, forward);
    if (d >= 0 && d < depth) depth = d;
  }
  if (!Number.isFinite(depth)) depth = 0;
  // The contour can curl behind an isolated defender. Don't follow that
  // extension past the opposing rank into its empty rear.
  depth = Math.min(
    depth,
    Math.max(0, along(clicked, u, forward) - attackRange / 2),
  );
  const front = { x: u.x + forward.x * depth, y: u.y + forward.y * depth };
  let left = -attackRange,
    right = attackRange;
  let lower: Unit | undefined, upper: Unit | undefined;
  for (const v of allies) {
    const offset = across(v, u, forward);
    if (offset < -1e-8 && offset / 2 > left) {
      left = offset / 2;
      lower = v;
    }
    if (offset > 1e-8 && offset / 2 < right) {
      right = offset / 2;
      upper = v;
    }
  }
  const neighbors = [lower, upper].flatMap((v) => (v ? [v.id] : []));
  return {
    origin,
    forward,
    front,
    left,
    right,
    preferred: clicked.id,
    neighbors,
  };
}

// Once one part of the line makes contact, its neighbors can advance a
// little farther, but a retreating enemy cannot draw them off on their own.
export function advanceLimit(u: Unit, units: Unit[], goal: Point) {
  const s = u.sector!;
  const depth = along(goal, u, s.forward);
  if (depth <= 0) return Infinity;
  let support = -Infinity;
  for (const v of units) {
    if (v.sector && s.neighbors.includes(v.id)) {
      support = Math.max(support, along(v, u, s.forward));
    }
  }
  if (support === -Infinity) return Infinity;
  return (
    (Math.max(0, support + attackRange) *
      Math.hypot(goal.x - u.x, goal.y - u.y)) /
    depth
  );
}

export function opponent(s: Sector, u: Unit, units: Unit[]) {
  let best: Unit | undefined;
  let nearest = Infinity;
  for (const v of units) {
    if (v.side === u.side) continue;
    const offset = across(v, s.origin, s.forward);
    if (
      offset < s.left ||
      offset >= s.right ||
      along(v, s.origin, s.forward) < 0
    )
      continue;
    const d = Math.hypot(v.x - s.origin.x, v.y - s.origin.y);
    if (
      d < nearest ||
      (d === nearest &&
        best &&
        (v.id === s.preferred || (best.id !== s.preferred && v.id < best.id)))
    ) {
      best = v;
      nearest = d;
    }
  }
  return best;
}
