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
  const front = Math.min(count, Math.max(5, Math.ceil(count / 2)));
  const slots = Array.from({ length: count }, (_, i) => {
    const rear = i >= front;
    const size = rear ? count - front : front;
    const along = depth * ((count - front) / count - Number(rear));
    const across =
      (side === "A" ? 1 : -1) * interval * ((i % front) - (size - 1) / 2);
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

// Hungarian assignment minimizes squared travel in cubic time, so a whole
// army can reform without the exponential cost of enumerating slot subsets.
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
  const n = members.length;
  const row = new Float64Array(n + 1),
    column = new Float64Array(n + 1),
    matched = new Int32Array(n + 1),
    previous = new Int32Array(n + 1);
  for (let i = 1; i <= n; i++) {
    matched[0] = i;
    let j = 0;
    const costs = new Float64Array(n + 1).fill(Infinity);
    const used = new Uint8Array(n + 1);
    do {
      used[j] = 1;
      const u = members[matched[j] - 1];
      let delta = Infinity,
        next = 0;
      for (let k = 1; k <= n; k++) {
        if (used[k]) continue;
        const p = slots[k - 1];
        const cost =
          (u.x - p.x) ** 2 + (u.y - p.y) ** 2 - row[matched[j]] - column[k];
        if (cost < costs[k]) {
          costs[k] = cost;
          previous[k] = j;
        }
        if (costs[k] < delta) {
          delta = costs[k];
          next = k;
        }
      }
      for (let k = 0; k <= n; k++) {
        if (used[k]) {
          row[matched[k]] += delta;
          column[k] -= delta;
        } else costs[k] -= delta;
      }
      j = next;
    } while (matched[j]);
    do {
      const k = previous[j];
      matched[j] = matched[k];
      j = k;
    } while (j);
  }
  const destinations = new Array<Point & { id: string }>(n);
  for (let j = 1; j <= n; j++) {
    destinations[matched[j] - 1] = {
      id: members[matched[j] - 1].id,
      ...slots[j - 1],
    };
  }
  return destinations;
}
