import type { Field, Point as Position, Unit } from "./sim";
import { width, height, influenceRadius, weight } from "./geometry";

// Follow the simulation curve up close. Beyond one unit spacing, extend
// each contribution with a smooth tail for the white line alone.
// This scale matches both value and slope at the join for a cubic falloff.
const join = 105;
const joinWeight = weight(join);
const scale = 3 * join * (influenceRadius - join);

function sample(field: Field, x: number, y: number, inverseArea: number) {
  let a = 0,
    b = 0,
    frontA = 0,
    frontB = 0;
  for (const u of field.units) {
    const r2 = ((x - u.x) ** 2 + (y - u.y) ** 2) * inverseArea;
    const local = r2 < influenceRadius ** 2 ? weight(Math.sqrt(r2)) : 0;
    let visual = local;
    if (r2 > join ** 2) {
      const t = scale / (scale + r2 - join ** 2);
      visual = joinWeight * t * t * t;
    }
    if (u.side === "A") {
      a += local;
      frontA += visual;
    } else {
      b += local;
      frontB += visual;
    }
  }
  return { overlay: a - b, front: frontA - frontB };
}

type Point = [number, number];
type Segment = [Point, Point];

// Face across the nearest part of the white front, from friendly territory
// into enemy territory. Average over a rank's width to smooth grid corners.
export function frontFacing(
  segments: Segment[],
  center: Position,
  side: Unit["side"],
): Position {
  let nearest: Segment | undefined;
  let point = center;
  let distance = Infinity;
  for (const segment of segments) {
    const [[x, y], [xx, yy]] = segment;
    const dx = xx - x,
      dy = yy - y;
    const length2 = dx * dx + dy * dy;
    if (!length2) continue;
    const t = Math.max(0, Math.min(1,
      ((center.x - x) * dx + (center.y - y) * dy) / length2));
    const p = { x: x + t * dx, y: y + t * dy };
    const d = (p.x - center.x) ** 2 + (p.y - center.y) ** 2;
    if (d < distance) {
      nearest = segment;
      point = p;
      distance = d;
    }
  }
  if (!nearest) return { x: side === "A" ? 1 : -1, y: 0 };
  let x = 0,
    y = 0;
  for (const [[ax, ay], [bx, by]] of segments) {
    const d2 =
      ((ax + bx) / 2 - point.x) ** 2 + ((ay + by) / 2 - point.y) ** 2;
    const weight = Math.max(0, 1 - d2 / 52 ** 2);
    // traceFront keeps blue on the right of each directed segment.
    x += (by - ay) * weight;
    y -= (bx - ax) * weight;
  }
  if (Math.hypot(x, y) < 1e-8) {
    x = nearest[1][1] - nearest[0][1];
    y = nearest[0][0] - nearest[1][0];
  }
  const length = Math.hypot(x, y) * (side === "A" ? 1 : -1);
  return {
    x: Math.abs(x) < 1e-10 ? 0 : x / length,
    y: Math.abs(y) < 1e-10 ? 0 : y / length,
  };
}

export const spacing = 3,
  columns = width / spacing,
  rows = height / spacing;

// A horizontal ray from an interior point crosses the outline an odd number of times.
function contains(path: Segment[], unit: { x: number; y: number }) {
  let inside = false;
  for (const [[x, y], [xx, yy]] of path) {
    if (y > unit.y === yy > unit.y) continue;
    const crossing = x + ((unit.y - y) * (xx - x)) / (yy - y);
    if (unit.x < crossing) inside = !inside;
  }
  return inside;
}

// Each crossing is shared by adjacent cells. Keep open fronts and only
// retain a closed contour if its interior side has a unit inside it.
function occupiedFronts(field: Field, segments: Segment[]) {
  const next = new Map(segments);
  const incoming = new Set(next.values());
  const visible: Segment[] = [];
  function walk(start: Point) {
    const path: Segment[] = [];
    let a = start;
    let area = 0;
    while (next.has(a)) {
      const b = next.get(a)!;
      next.delete(a);
      path.push([a, b]);
      area += a[0] * b[1] - b[0] * a[1];
      a = b;
    }
    // Clockwise paths in screen coordinates enclose blue.
    const side = area > 0 ? "A" : "B";
    const open = a !== start;
    if (
      open ||
      (area !== 0 &&
        field.units.some((u) => u.side === side && contains(path, u)))
    ) {
      visible.push(...path);
    }
  }
  // Start at the boundary first so an open path is never split in two.
  for (const p of next.keys()) if (!incoming.has(p)) walk(p);
  for (const p of next.keys()) walk(p);
  return visible;
}

function colorPixel(pixels: Uint8ClampedArray, n: number, d: number) {
  pixels[n] = d > 0 ? 47 : 255;
  pixels[n + 1] = d > 0 ? 157 : 102;
  pixels[n + 2] = d > 0 ? 242 : 78;
  pixels[n + 3] = 100 * Math.min(1, Math.abs(d) ** 0.65);
}

function crosses(a: number, b: number) {
  const blueA = a > 0,
    blueB = b > 0;
  return blueA !== blueB;
}

// Marching squares. Calculate each crossing once. Neighboring cells share
// the same Point object so occupiedFronts can follow the line by identity.
export function traceFront(field: Field, pixels?: Uint8ClampedArray) {
  const inverseArea = 1 / field.scale ** 2;
  const segments: Segment[] = [];
  const above: (Point | null)[] = [];
  const prev = new Float64Array(columns + 1);
  for (let j = 0; j <= rows; j++) {
    let west: Point | null = null;
    let tl = 0,
      bl = 0;
    for (let i = 0; i <= columns; i++) {
      const x = i * spacing,
        y = j * spacing;
      const { overlay, front: br } = sample(field, x, y, inverseArea);
      if (pixels) colorPixel(pixels, 4 * (j * (columns + 1) + i), overlay);

      const tr = prev[i];
      const north = above[i];
      const east: Point | null =
        j && crosses(tr, br)
          ? [x, y - spacing + (spacing * tr) / (tr - br)]
          : null;
      const south: Point | null =
        i && crosses(bl, br)
          ? [x - spacing + (spacing * bl) / (bl - br), y]
          : null;
      if (i && j && (north || east || south || west)) {
        // Pair clockwise crossings with blue on the right. When all four
        // edges cross, the center sign determines which corners connect.
        const points = [north, east, south, west].filter(
          (p): p is Point => !!p,
        );
        let forward = tl > 0;
        const centerBlue = tl + tr + bl + br > 0;
        if (points.length === 4 && centerBlue !== forward) {
          points.push(points.shift()!);
          forward = !forward;
        }
        for (let k = 0; k < points.length; k += 2) {
          const a = points[k],
            b = points[k + 1];
          segments.push(forward ? [a, b] : [b, a]);
        }
      }
      above[i] = south;
      west = east;
      prev[i] = br;
      tl = tr;
      bl = br;
    }
  }
  return occupiedFronts(field, segments);
}
