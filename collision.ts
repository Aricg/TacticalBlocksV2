import { height, width } from "./geometry";
import type { Field, Point, Unit } from "./sim";

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const turns = [0, 30, -30, 60, -60, 90, -90].map((deg) => [
  Math.cos((deg * Math.PI) / 180),
  Math.sin((deg * Math.PI) / 180),
]);

// Relative motion reduces two swept circles to one segment and a point.
function collides(
  a: Point,
  end: Point,
  b: Point,
  other: Point,
  diameter: number,
) {
  const x = a.x - b.x,
    y = a.y - b.y;
  const dx = end.x - a.x - (other.x - b.x),
    dy = end.y - a.y - (other.y - b.y);
  const closing = -(x * dx + y * dy);
  if (closing <= 0) return false;
  const t = Math.min(1, closing / (dx * dx + dy * dy));
  return (x + t * dx) ** 2 + (y + t * dy) ** 2 < diameter ** 2 - 1e-8;
}

export function resolveMoves(
  units: Unit[],
  desired: Map<Unit, Point>,
  { scale, attackRange, speed }: Field,
) {
  const diameter = 44 * scale,
    yieldLimit = 24 * scale,
    blockLimit = 16 * scale;
  const order = units.slice().sort((a, b) => (a.id < b.id ? -1 : 1));
  const steps = new Map<Unit, Point>();
  const holding = new Set<Unit>();
  function blocker(u: Unit, p: Point) {
    return order.find(
      (v) => v !== u && collides(u, p, v, steps.get(v) ?? v, diameter),
    );
  }
  function inside(p: Point) {
    return p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height;
  }

  // Only idle units volunteer to shift. Explicit orders always take priority.
  for (const u of order) {
    if (u.target || u.sector) continue;
    const home = u.home ?? u;
    const engaged = order.some(
      (v) => v.side !== u.side && distance(u, v) <= attackRange + 1e-8,
    );
    for (const v of order) {
      const next = desired.get(v);
      if (!next || distance(u, v) > attackRange) continue;
      const friendly = v.side === u.side;
      if (friendly && engaged) continue;
      const goal =
        v.target ??
        (v.enemy ? units.find((w) => w.id === v.enemy) : v.sector?.front);
      if (!goal || distance(goal, home) < diameter) continue;
      const d = distance(v, next);
      if (d < 1e-8) continue;
      const dx = (next.x - v.x) / d,
        dy = (next.y - v.y) / d;
      const along = (u.x - v.x) * dx + (u.y - v.y) * dy;
      const offset = (u.y - v.y) * dx - (u.x - v.x) * dy;
      if (
        along <= 0 ||
        along >= distance(v, goal) ||
        Math.abs(offset) > diameter + (friendly ? 0 : blockLimit)
      )
        continue;
      // Allies widen the gap. Defenders close it without pursuing the mover.
      // At a boundary the mover needs the open side to pass.
      const sign = Math.sign(offset || 1);
      const clearance = Math.max(0, diameter - yieldLimit - Math.abs(offset));
      if (
        friendly &&
        !inside({
          x: v.x + dy * sign * clearance,
          y: v.y - dx * sign * clearance,
        })
      )
        continue;
      holding.add(u);
      const shift = friendly
        ? sign * Math.min(speed, diameter - Math.abs(offset))
        : -Math.sign(offset) * Math.min(speed / 2, Math.abs(offset));
      const p = { x: u.x - dy * shift, y: u.y + dx * shift };
      if (
        !shift ||
        distance(p, home) > (friendly ? yieldLimit : blockLimit) + 1e-8 ||
        !inside(p) ||
        (friendly &&
          order.some(
            (w) => w.side !== u.side && distance(p, w) <= attackRange,
          )) ||
        blocker(u, p)
      )
        continue;
      u.home ??= { x: u.x, y: u.y };
      steps.set(u, p);
      break;
    }
  }

  // Reserve one step per mover. Steer around teammates, never auto-route
  // around the end of an enemy line.
  for (const u of order) {
    const next = desired.get(u);
    if (!next) continue;
    const dx = next.x - u.x,
      dy = next.y - u.y;
    for (const [cos, sin] of turns) {
      const p =
        cos === 1
          ? next
          : { x: u.x + dx * cos - dy * sin, y: u.y + dy * cos + dx * sin };
      if (!inside(p)) continue;
      const v = blocker(u, p);
      if (!v) {
        steps.set(u, p);
        if (p === u.target) u.target = undefined;
        break;
      }
      if (cos === 1 && v.side !== u.side) {
        u.blocked = v.id;
        break;
      }
      if (
        cos === 1 &&
        u.target &&
        !desired.has(v) &&
        distance(u.target, v) < diameter
      ) {
        u.target = undefined;
        break;
      }
    }
  }
  // Return after traffic has passed. Never displace another unit to do so.
  for (const u of order) {
    if (!u.home || steps.has(u) || holding.has(u)) continue;
    if (order.some((v) => v.side !== u.side && distance(v, u) <= attackRange))
      continue;
    const d = distance(u, u.home);
    const p =
      d <= speed
        ? u.home
        : {
            x: u.x + ((u.home.x - u.x) * speed) / d,
            y: u.y + ((u.home.y - u.y) * speed) / d,
          };
    if (!blocker(u, p)) {
      steps.set(u, p);
      if (p === u.home) u.home = undefined;
    }
  }
  for (const [u, p] of steps) {
    u.x = p.x;
    u.y = p.y;
  }
}
