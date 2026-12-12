export const scenarios = [
  "Equal lines",
  "Isolated",
  "Supported",
  "One side",
  "Surrounded",
  "Recovery",
  "Split line",
] as const;
export type Preset = (typeof scenarios)[number];
type Point = { x: number; y: number };
type Unit = Point & { id: string; side: "A" | "B"; target?: Point };
export const width = 900,
  height = 600;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const influenceRadius = 220;
export const weight = (d: number) => Math.max(0, 1 - d / influenceRadius) ** 2;

export class Field {
  units: Unit[] = [];
  preset: Preset = "Equal lines";
  ticks = 0;
  constructor(name: Preset = "Equal lines") {
    this.load(name);
  }
  reset() {
    this.load(this.preset);
  }
  load(name: Preset) {
    this.preset = name;
    this.units = [];
    this.ticks = 0;
    if (name === "Equal lines" || name === "Split line") {
      for (const [i, y] of [300, 195, 405, 90, 510].entries()) {
        this.place("A" + (i + 1), 360, y);
        this.place("B" + (i + 1), 540, y);
      }
      if (name === "Split line") {
        this.place("A1", 608, 253);
        this.place("A2", 678, 144);
        this.place("A3", 576, 453);
        this.place("A4", 464, 29);
        this.place("A5", 388, 547);
      }
      return;
    }
    this.place("A1", 450, 300);
    if (name === "Supported") {
      this.place("A2", 390, 245);
      this.place("A3", 390, 355);
    }
    const spread = name === "Surrounded" || name === "Recovery";
    const offsets = spread
      ? [
          [100, 0],
          [0, 100],
          [-100, 0],
          [0, -100],
        ]
      : [
          [96, 28],
          [96, -28],
          [60, 80],
          [60, -80],
        ];
    if (name === "Isolated" || name === "Supported") offsets.splice(1);
    offsets.forEach(([x, y], i) => {
      const id = "B" + (i + 1);
      this.place(id, 450 + x, 300 + y);
      if (name === "Recovery") this.move(id, 450 + x * 2.7, 300 + y * 2.7);
    });
  }
  check(x: number, y: number) {
    if (!(x >= 0 && x <= width && y >= 0 && y <= height))
      throw RangeError("Outside field");
  }
  place(id: string, x: number, y: number) {
    this.check(x, y);
    const side = id[0];
    if (side !== "A" && side !== "B") throw Error("Use A or B prefix");
    const u = this.units.find((v) => v.id === id);
    if (u) Object.assign(u, { x, y, target: undefined });
    else this.units.push({ id, side, x, y });
  }
  unit(id: string) {
    const u = this.units.find((v) => v.id === id);
    if (!u) throw Error("Unknown unit " + id);
    return u;
  }
  move(id: string, x: number, y: number) {
    this.check(x, y);
    this.unit(id).target = { x, y };
  }
  step(n = 1) {
    if (!Number.isSafeInteger(n) || n < 0)
      throw RangeError("Expected whole ticks");
    for (let i = 0; i < n; i++) {
      this.ticks++;
      for (const u of this.units) {
        const t = u.target;
        if (!t) continue;
        const d = distance(u, t);
        if (d <= 2) this.place(u.id, t.x, t.y);
        else {
          u.x += (2 * (t.x - u.x)) / d;
          u.y += (2 * (t.y - u.y)) / d;
        }
      }
    }
  }
  influence(x: number, y: number) {
    const sums = { A: 0, B: 0 };
    for (const u of this.units) sums[u.side] += weight(distance(u, { x, y }));
    return sums;
  }
  exposure(id: string) {
    const u = this.unit(id);
    let allies = 0,
      enemies = 0,
      x = 0,
      y = 0;
    for (const v of this.units) {
      if (u === v) continue;
      const d = distance(u, v),
        w = weight(d);
      if (u.side === v.side) allies += w;
      else {
        enemies += w;
        if (d) {
          x += (w * (v.x - u.x)) / d;
          y += (w * (v.y - u.y)) / d;
        }
      }
    }
    // Opposing bearings cancel. Scale directional dispersion by enemy presence.
    const isolation = 35 / (1 + 4 * allies);
    const proximity = (30 * enemies) / (0.5 + enemies);
    const surround =
      (35 * Math.max(0, enemies - Math.hypot(x, y))) / (0.25 + enemies);
    return {
      allies,
      enemies,
      isolation,
      proximity,
      surround,
      total: isolation + proximity + surround,
    };
  }
}
