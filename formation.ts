import { height, width } from "./geometry";
import type { Point, Unit } from "./sim";
import { frontFacing, type traceFront } from "./front";

const depth = 30,
  interval = 26;
const mean = (values: number[]) =>
  values.reduce((sum, n) => sum + n, 0) / values.length;

// Fill the front first and center each shortened rank. Keep the center of
// mass at the rally point so repeated formation orders don't drift.
export function formation(
  side: Unit["side"],
  count: number,
  center: Point,
  occupied: Point[] = [],
  forward: Point = { x: side === "A" ? 1 : -1, y: 0 },
) {
  const front = Math.min(count, 5);
  const slots = Array.from({ length: count }, (_, i) => {
    const rear = i >= front;
    const size = rear ? count - front : front;
    const along = depth * ((count - front) / count - Number(rear));
    const across =
      (side === "A" ? 1 : -1) * interval * ((i % 5) - (size - 1) / 2);
    return {
      x: forward.x * along - forward.y * across,
      y: forward.y * along + forward.x * across,
    };
  });
  const xs = slots.map((p) => p.x),
    ys = slots.map((p) => p.y);
  const x = Math.max(
    -Math.min(...xs),
    Math.min(center.x, width - Math.max(...xs)),
  );
  const y = Math.max(
    -Math.min(...ys),
    Math.min(center.y, height - Math.max(...ys)),
  );
  // Leave space for other groups when their centers coincide.
  for (let radius = 0; radius <= Math.max(width, height); radius += 10) {
    for (let dx = -radius; dx <= radius; dx += 10)
      for (let dy = -radius; dy <= radius; dy += 10) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const points = slots.map((p) => ({ x: x + p.x + dx, y: y + p.y + dy }));
        if (
          points.every(
            (p) =>
              p.x >= 0 &&
              p.x <= width &&
              p.y >= 0 &&
              p.y <= height &&
              occupied.every(
                (v) => Math.hypot(p.x - v.x, p.y - v.y) >= interval,
              ),
          )
        )
          return points;
      }
  }
  throw Error("No space for formation");
}

// A ten-unit group has only 1024 possible subsets of filled positions.
// Minimize total squared travel, which favors short, uncrossed moves.
export function regroup(
  members: Unit[],
  occupied: Point[],
  front: ReturnType<typeof traceFront>,
) {
  const center = {
    x: mean(members.map((u) => u.x)),
    y: mean(members.map((u) => u.y)),
  };
  const side = members[0].side;
  const slots = formation(
    side, members.length, center, occupied, frontFacing(front, center, side),
  );
  const costs = new Float64Array(1 << members.length).fill(Infinity);
  const choice = new Uint8Array(costs.length);
  function assign(i: number, mask: number): number {
    if (i === members.length) return 0;
    if (costs[mask] !== Infinity) return costs[mask];
    for (const [j, p] of slots.entries()) {
      if (mask & (1 << j)) continue;
      const d = (members[i].x - p.x) ** 2 + (members[i].y - p.y) ** 2;
      const cost = d + assign(i + 1, mask | (1 << j));
      if (cost < costs[mask]) {
        costs[mask] = cost;
        choice[mask] = j;
      }
    }
    return costs[mask];
  }
  assign(0, 0);
  let mask = 0;
  return members.map((u) => {
    const j = choice[mask];
    mask |= 1 << j;
    return { id: u.id, ...slots[j] };
  });
}
