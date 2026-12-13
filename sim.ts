import { formation, regroup } from "./formation";
import { resolveMoves } from "./collision";
import { advanceLimit, facing, sector, opponent, type Sector } from "./line";
import { traceFront } from "./front";
import { width, height, attackRange, weight } from "./geometry";
export * from "./geometry";

export type Point = { x: number; y: number };
export type Unit = Point & {
  id: string;
  side: "A" | "B";
  group?: number;
  target?: Point;
  home?: Point;
  blocked?: string;
  enemy?: string;
  sector?: Sector;
  hp: number;
  nextHit: number;
};
export const maxHealth = 100,
  hitInterval = 60;
export type Hit = Point & {
  id: string;
  tick: number;
  damage: number;
  defeated: boolean;
};
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const byId = (a: Unit, b: Unit) => (a.id < b.id ? -1 : 1);
export class Field {
  units: Unit[] = [];
  ticks = 0;
  hits: Hit[] = [];
  readonly attackRange: number;
  readonly speed: number;
  constructor(readonly scale = 0.4) {
    this.attackRange = attackRange * scale;
    this.speed = 2 * Math.sqrt(scale);
    for (const side of ["A", "B"] as const) {
      for (const [i, center] of [120, 300, 480].entries()) {
        const origin = { x: side === "A" ? 319 : width - 319, y: center };
        for (const [j, p] of formation(side, 10, origin).entries()) {
          const id = side + (i * 10 + j + 1);
          this.place(id, p.x, p.y);
          this.unit(id).group = i + 1;
        }
      }
    }
  }
  groupOf(id: string) {
    const member = this.unit(id);
    return this.units
      .filter(
        (u) =>
          u === member ||
          (member.group !== undefined &&
            u.side === member.side &&
            u.group === member.group),
      )
      .map((u) => u.id);
  }
  reform(ids: string[]) {
    const selected = new Set(ids);
    const members = [...selected].map((id) => this.unit(id)).sort(byId);
    if (!members.length) return [];
    const side = members[0].side;
    if (members.some((u) => u.side !== side))
      throw Error("Choose units on one team");
    const destinations = regroup(
      members,
      this.units.filter((u) => !selected.has(u.id)),
      traceFront(this),
    );
    // Reuse a complete group's identity; partial selections split off and
    // selections spanning groups merge under a new, selectable identity.
    const oldGroup = members[0].group;
    const complete =
      oldGroup !== undefined &&
      members.every((u) => u.group === oldGroup) &&
      this.groupOf(members[0].id).length === members.length;
    const group = complete ? oldGroup : Math.max(
      0, ...this.units.filter((u) => u.side === side).map((u) => u.group ?? 0),
    ) + 1;
    for (const u of members) u.group = group;
    for (const p of destinations) {
      if (distance(this.unit(p.id), p) < 1e-8) this.stop(p.id);
      else this.move(p.id, p.x, p.y);
    }
    return [...selected];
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
    if (u)
      Object.assign(u, {
        x,
        y,
        target: undefined,
        enemy: undefined,
        sector: undefined,
        home: undefined,
        blocked: undefined,
      });
    else this.units.push({ id, side, x, y, hp: maxHealth, nextHit: 0 });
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
    u.sector = undefined;
    u.home = undefined;
    u.blocked = undefined;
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
    this.attackGroup([id], enemy);
  }
  attackGroup(ids: string[], enemy: string) {
    if (!ids.length) return;
    const clicked = this.unit(enemy);
    const group = ids.map((id) => this.unit(id)).sort(byId);
    if (group.some((u) => u.side === clicked.side))
      throw Error("Choose an opposing unit");
    const rank = this.units.filter((u) => u.side !== clicked.side).sort(byId);
    const front = traceFront(this);
    // Each battle group keeps its own facing, including when only one file
    // is selected or another group has already advanced.
    const axes = new Map<number | undefined, Point>();
    for (const u of group) {
      u.target = undefined;
      u.home = undefined;
      u.blocked = undefined;
      let axis = axes.get(u.group);
      if (!axis) {
        const formation = u.group
          ? rank.filter((v) => v.group === u.group)
          : group.length > 1
            ? group
            : rank;
        axis = facing(formation, clicked);
        axes.set(u.group, axis);
      }
      u.sector = sector(u, rank, axis, front, clicked, this.attackRange);
      u.enemy = opponent(u.sector, u, this.units)?.id;
    }
  }
  stop(id: string) {
    const u = this.unit(id);
    u.target = undefined;
    u.enemy = undefined;
    u.sector = undefined;
    u.home = undefined;
    u.blocked = undefined;
  }
  inRange(id: string) {
    const u = this.unit(id);
    return (
      !!u.enemy && distance(u, this.unit(u.enemy)) <= this.attackRange + 1e-8
    );
  }
  // Contact is temporary. Only explicit orders set enemy and cause pursuit.
  engagedWith(u: Unit): Unit | undefined {
    let nearest: Unit | undefined;
    const range2 = (this.attackRange + 1e-8) ** 2;
    let best = Infinity;
    for (const v of this.units) {
      if (u.side === v.side) continue;
      const d2 = (v.x - u.x) ** 2 + (v.y - u.y) ** 2;
      if (d2 > range2) continue;
      if (v.id === u.enemy) return v;
      if (d2 < best || (d2 === best && nearest && v.id < nearest.id)) {
        best = d2;
        nearest = v;
      }
    }
    return nearest;
  }
  damageAgainst(id: string) {
    return Math.round(8 * (1 + this.exposure(id).total / 50));
  }
  private resolveCombat() {
    if (this.hits.length)
      this.hits = this.hits.filter((hit) => this.ticks - hit.tick < 30);
    // All hits use the same post-movement positions. A lethal hit cannot
    // prevent a simultaneous strike or change another target's support.
    const strikes = new Map<Unit, number>();
    for (const u of this.units) {
      if (this.ticks < u.nextHit) continue;
      const target = this.engagedWith(u);
      if (!target) continue;
      strikes.set(target, (strikes.get(target) ?? 0) + 1);
      u.nextHit = this.ticks + hitInterval;
    }
    const dead = new Set<string>();
    for (const [target, count] of strikes) {
      const damage = Math.min(target.hp, count * this.damageAgainst(target.id));
      target.hp -= damage;
      if (target.hp === 0) dead.add(target.id);
      this.hits.push({
        id: target.id,
        x: target.x,
        y: target.y,
        damage,
        tick: this.ticks,
        defeated: target.hp === 0,
      });
    }
    if (!dead.size) return;
    this.units = this.units.filter((u) => u.hp > 0);
    // Preserve the section after a casualty. Hold ground gained if no
    // other opponent is in that section, even if the clicked unit died.
    for (const u of this.units) {
      if (u.blocked && dead.has(u.blocked)) u.blocked = undefined;
      if (!u.sector) continue;
      if (!this.units.some((v) => v.side !== u.side)) {
        this.stop(u.id);
      } else if (u.enemy && dead.has(u.enemy)) {
        u.sector.front = { x: u.x, y: u.y };
        u.enemy = opponent(u.sector, u, this.units)?.id;
      }
    }
  }
  step(n = 1) {
    if (!Number.isSafeInteger(n) || n < 0)
      throw RangeError("Expected whole ticks");
    for (let i = 0; i < n; i++) {
      this.ticks++;
      // Read all targets before moving so pursuit is independent of unit order.
      const moves = new Map<Unit, Point>();
      for (const u of this.units) {
        u.blocked = undefined;
        const contact = u.sector
          ? opponent(u.sector, u, this.units)
          : undefined;
        u.enemy = contact?.id;
        const t = contact ?? u.sector?.front ?? u.target;
        if (!t) continue;
        const d = distance(u, t);
        const remaining = d - (u.enemy ? this.attackRange : 0);
        if (u.target && d <= this.speed) {
          moves.set(u, t);
        } else if (remaining > 1e-8) {
          const limit = u.sector ? advanceLimit(u, this.units, t) : Infinity;
          if (limit < 1e-8) continue;
          const fraction = Math.min(this.speed, remaining, limit) / d;
          moves.set(u, {
            x: u.x + (t.x - u.x) * fraction,
            y: u.y + (t.y - u.y) * fraction,
          });
        }
      }
      if (moves.size || this.units.some((u) => u.home))
        resolveMoves(this.units, moves, this);
      this.resolveCombat();
    }
  }
  influence(x: number, y: number) {
    const sums = { A: 0, B: 0 };
    for (const u of this.units)
      sums[u.side] += weight(distance(u, { x, y }) / this.scale);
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
        w = weight(d / this.scale);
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
