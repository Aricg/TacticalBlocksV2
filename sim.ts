type Point = { x: number; y: number };
type Unit = Point & {
  id: string;
  side: "A" | "B";
  target?: Point;
  enemy?: string;
};
export const width = 900,
  height = 600;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const attackRange = 76;
export const influenceRadius = 220;
export const weight = (d: number) => Math.max(0, 1 - d / influenceRadius) ** 2;

export class Field {
  units: Unit[] = [];
  ticks = 0;
  constructor() {
    for (const [i, y] of [300, 195, 405, 90, 510].entries()) {
      this.place("A" + (i + 1), 360, y);
      this.place("B" + (i + 1), 540, y);
    }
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
    if (u) Object.assign(u, { x, y, target: undefined, enemy: undefined });
    else this.units.push({ id, side, x, y });
  }
  unit(id: string) {
    const u = this.units.find((v) => v.id === id);
    if (!u) throw Error("Unknown unit " + id);
    return u;
  }
  move(id: string, x: number, y: number) {
    this.check(x, y);
    const u = this.unit(id);
    u.enemy = undefined;
    u.target = { x, y };
  }
  moveGroup(ids: string[], x: number, y: number) {
    this.check(x, y);
    if (!ids.length) return;
    const group = ids.map((id) => this.unit(id));
    // Translate the formation as a whole, even near the field edges.
    function shift(values: number[], goal: number, limit: number) {
      const center = values.reduce((a, b) => a + b, 0) / values.length;
      return Math.max(
        -Math.min(...values),
        Math.min(limit - Math.max(...values), goal - center),
      );
    }
    const dx = shift(
      group.map((u) => u.x),
      x,
      width,
    );
    const dy = shift(
      group.map((u) => u.y),
      y,
      height,
    );
    for (const u of group) this.move(u.id, u.x + dx, u.y + dy);
  }
  attack(id: string, enemy: string) {
    const u = this.unit(id);
    if (u.side === this.unit(enemy).side)
      throw Error("Choose an opposing unit");
    u.target = undefined;
    u.enemy = enemy;
  }
  stop(id: string) {
    const u = this.unit(id);
    u.target = undefined;
    u.enemy = undefined;
  }
  inRange(id: string) {
    const u = this.unit(id);
    return !!u.enemy && distance(u, this.unit(u.enemy)) <= attackRange + 1e-8;
  }
  step(n = 1) {
    if (!Number.isSafeInteger(n) || n < 0)
      throw RangeError("Expected whole ticks");
    for (let i = 0; i < n; i++) {
      this.ticks++;
      // Read all targets before moving so pursuit is independent of unit order.
      const moves: [Unit, Point][] = [];
      for (const u of this.units) {
        const t = u.enemy ? this.unit(u.enemy) : u.target;
        if (!t) continue;
        const d = distance(u, t);
        const remaining = d - (u.enemy ? attackRange : 0);
        if (u.target && d <= 2) {
          moves.push([u, t]);
          u.target = undefined;
        } else if (remaining > 1e-8) {
          const fraction = Math.min(2, remaining) / d;
          moves.push([
            u,
            {
              x: u.x + (t.x - u.x) * fraction,
              y: u.y + (t.y - u.y) * fraction,
            },
          ]);
        }
      }
      for (const [u, pos] of moves) Object.assign(u, pos);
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
