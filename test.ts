import { createFrameClock } from "./clock";
import test from "node:test";
import assert from "node:assert/strict";
import { Field, width, height } from "./sim";
import { traceFront, frontFacing } from "./front";

// Original five-unit layout for the full-size positioning and collision fixtures.
function singleRank() {
  const f = new Field(1);
  f.units = [];
  for (const [i, y] of [300, 195, 405, 90, 510].entries()) {
    f.place("A" + (i + 1), 360, y);
    f.place("B" + (i + 1), 540, y);
  }
  return f;
}

const flank = [
  [96, 28],
  [96, -28],
  [60, 80],
  [60, -80],
];
const ring = [
  [100, 0],
  [0, 100],
  [-100, 0],
  [0, -100],
];
function opponents(offsets = flank.slice(0, 1)) {
  const f = singleRank();
  f.units = [];
  f.place("A1", 450, 300);
  offsets.forEach(([x, y], i) => f.place("B" + (i + 1), 450 + x, 300 + y));
  return f;
}
function supported() {
  const f = opponents();
  f.place("A2", 390, 245);
  f.place("A3", 390, 355);
  return f;
}
function withdrawal() {
  const f = opponents(ring);
  ring.forEach(([x, y], i) =>
    f.move("B" + (i + 1), 450 + x * 2.7, 300 + y * 2.7),
  );
  return f;
}
function splitLine() {
  const f = singleRank();
  f.place("A1", 608, 253);
  f.place("A2", 678, 144);
  f.place("A3", 576, 453);
  f.place("A4", 464, 29);
  f.place("A5", 388, 547);
  return f;
}

test("equal lines hold a centered front with neutral flanks", () => {
  const f = singleRank();
  const initial = JSON.stringify(f.units);
  f.step(600);
  assert.equal(JSON.stringify(f.units), initial);
  for (let y = 0; y <= 600; y += 5) {
    const { A, B } = f.influence(450, y);
    assert.ok(A === B && A > 0);
    const left = f.influence(440, y),
      right = f.influence(460, y);
    assert.ok(left.A > left.B && right.B > right.A);
  }
  assert.deepEqual(f.influence(0, 300), { A: 0, B: 0 });
});
test("allies protect an isolated unit", () => {
  const a = opponents().exposure("A1"),
    b = supported().exposure("A1");
  assert.equal(a.enemies, b.enemies);
  assert.ok(a.total > b.total + 15);
});
test("same four distances, different bearings", () => {
  const a = opponents(flank),
    b = opponents(ring);
  for (const f of [a, b])
    assert.deepEqual(
      f.units.slice(1).map((u) => Math.hypot(u.x - 450, u.y - 300)),
      [100, 100, 100, 100],
    );
  assert.ok(b.exposure("A1").total > a.exposure("A1").total + 15);
});
test("withdrawal restores baseline continuously and replays exactly", () => {
  const run = (f: Field) =>
    Array.from({ length: 86 }, () => {
      const n = f.exposure("A1").total;
      f.step();
      return n;
    });
  const scores = run(withdrawal());
  assert.ok(scores[0] > 80);
  assert.ok(scores.every((n, i) => !i || n <= scores[i - 1]));
  assert.equal(scores.at(-1), 35);
  assert.deepEqual(run(withdrawal()), scores);
});
test("fractional placement and moves for both teams", () => {
  for (const id of ["A1", "B1"]) {
    const f = singleRank();
    f.place(id, 10.25, 15);
    f.move(id, 13.25, 19);
    f.step();
    assert.equal(f.unit(id).x, 11.45);
    f.step(2);
    assert.equal(f.unit(id).x, 13.25);
    assert.equal(f.unit(id).y, 19);
  }
});

test("zero influence still gives a continuous centered front and transparent overlay", () => {
  const f = opponents();
  f.place("A1", 100, 300);
  f.place("B1", 800, 300);
  const pixels = new Uint8ClampedArray(301 * 201 * 4);
  const segments = traceFront(f, pixels);
  assert.deepEqual(f.influence(450, 300), { A: 0, B: 0 });
  assert.equal(pixels[4 * (301 * 100 + 150) + 3], 0);
  assert.equal(segments.length, 200);
  for (const [i, segment] of segments.entries())
    assert.deepEqual(segment, [
      [450, 3 * i],
      [450, 3 * i + 3],
    ]);
});

test("fronts only end at field edges, including the split formation", () => {
  for (const f of [opponents(flank), opponents(ring), withdrawal()])
    assert.equal(traceFront(f).length, 0);
  for (const f of [singleRank(), opponents(), supported(), splitLine()]) {
    const ends = new Set<string>();
    const segments = traceFront(f);
    assert.ok(segments.length > 0);
    for (const [x, y] of segments.flat()) {
      if (x === 0 || x === width || y === 0 || y === height) continue;
      const key = x.toFixed(8) + "," + y.toFixed(8);
      if (!ends.delete(key)) ends.add(key);
    }
    assert.equal(ends.size, 0);
  }
});

test("dragging A5 between B3 and B5 keeps the distant left front smooth", () => {
  const f = singleRank();
  f.place("A1", 647, 247);
  f.place("A3", 667, 325);
  f.place("B1", 523, 317);
  // Reconstruct the playtest drag. The old nearest-unit fallback produced
  // a hook and jumped over 100 units across the row through B5.
  let previous: number | undefined;
  for (let x = 520; x <= 546; x++) {
    f.place("A5", x, 459);
    const crossings = new Set(
      traceFront(f)
        .flat()
        .filter(([px, py]) => py === 510 && px < 500)
        .map(([px]) => px),
    );
    assert.equal(crossings.size, 1);
    const [current] = crossings;
    if (previous !== undefined)
      assert.ok(Math.abs(current - previous) < 4, "jump at A5 x=" + x);
    previous = current;
  }
});

test("the long-range front leaves overlay opacity tied to simulation influence", () => {
  const f = splitLine();
  const pixels = new Uint8ClampedArray(301 * 201 * 4);
  traceFront(f, pixels);
  for (let y = 0; y <= height; y += 15)
    for (let x = 0; x <= width; x += 15) {
      const { A, B } = f.influence(x, y);
      const expected = 100 * Math.min(1, Math.abs(A - B) ** 0.65);
      assert.equal(
        pixels[4 * ((301 * y) / 3 + x / 3) + 3],
        Math.round(expected),
      );
    }
});

test("B2's empty pocket disappears while the main front stays", () => {
  const f = singleRank();
  const blue = [
    [432, 257],
    [400, 203],
    [403, 323],
    [458, 128],
    [376, 430],
  ];
  const coral = [
    [522, 302],
    [387, 152],
    [493, 343],
    [563, 263],
    [494, 431],
  ];
  for (const [i, [x, y]] of blue.entries()) f.place("A" + (i + 1), x, y);
  for (const [i, [x, y]] of coral.entries()) f.place("B" + (i + 1), x, y);
  const points = traceFront(f).flat();
  assert.ok(points.some(([, y]) => y === 0));
  assert.ok(points.some(([, y]) => y === height));
  assert.ok(!points.some(([x, y]) => x < 380 && y < 135));
});

test("a real surrounded unit keeps its closed front for either team", () => {
  for (const side of ["A", "B"]) {
    const f = withdrawal();
    f.step(85);
    if (side === "B")
      for (const u of f.units) u.side = u.side === "A" ? "B" : "A";
    const points = traceFront(f).flat();
    assert.ok(
      points.every(([x, y]) => x > 0 && x < width && y > 0 && y < height),
    );
    assert.ok(points.some(([x, y]) => y === 300 && x < 450));
    assert.ok(points.some(([x, y]) => y === 300 && x > 450));
  }
});

test("frame timing starts at zero and never sends negative ticks", () => {
  const ticks = createFrameClock();
  const f = singleRank();
  f.move("A1", 400, 300);
  for (const time of [100, 99, 109, 119, 1119]) f.step(ticks(time));
  assert.equal(f.ticks, 7);
  assert.equal(f.unit("A1").x, 374);
});

test("group moves keep offsets when the destination is near an edge", () => {
  const f = singleRank();
  f.moveGroup(["B1", "B2", "B3"], 700, 20);
  f.step(300);
  assert.deepEqual(
    ["B1", "B2", "B3"].map((id) => [f.unit(id).x, f.unit(id).y]),
    [
      [700, 105],
      [700, 0],
      [700, 210],
    ],
  );
});
test("attack follows a moving target, holds range, and can be replaced", () => {
  const f = singleRank();
  assert.throws(() => f.attack("A1", "A2"));
  f.move("A1", 10, 10);
  f.attack("A1", "B1");
  f.step(100);
  assert.equal(f.unit("A1").x, 464);
  assert.ok(f.inRange("A1"));
  f.move("B1", 600, 300);
  f.step(90);
  assert.equal(f.unit("A1").x, 524);
  f.move("A1", 100, 200);
  assert.equal(f.unit("A1").enemy, undefined);
  f.step(5);
  f.stop("A1");
  const x = f.unit("A1").x;
  f.step(50);
  assert.equal(f.unit("A1").x, x);
  f.attack("B1", "A1");
  f.stop("B1");
  assert.equal(f.unit("B1").enemy, undefined);
});
test("simultaneous pursuit is independent of iteration order", () => {
  const run = (reverse: boolean) => {
    const f = singleRank();
    if (reverse) f.units.reverse();
    f.attack("A1", "B1");
    f.attack("B1", "A1");
    f.step(100);
    return [f.unit("A1").x, f.unit("B1").x];
  };
  assert.deepEqual(run(true), run(false));
  assert.deepEqual(run(true), [412, 488]);
});

test("a flank click orders five independent matchups for either side", () => {
  for (const side of ["A", "B"]) {
    const other = side === "A" ? "B" : "A";
    const f = singleRank();
    const rank = f.units.filter((u) => u.side === side);
    const rows = rank.map((u) => u.y);
    f.attackGroup(rank.map((u) => u.id).reverse(), other + "4");
    f.step(160);
    assert.deepEqual(
      rank.map((u) => u.y),
      rows,
    );
    for (const u of rank) {
      assert.equal(u.enemy, other + u.id.slice(1));
      assert.equal(u.x, side === "A" ? 464 : 436);
      assert.ok(f.inRange(u.id));
    }
  }
});

test("an empty sector holds at the curved front and picks up new opposition", () => {
  const f = singleRank();
  f.units = f.units.filter((u) => u.id !== "B1");
  const crossing = traceFront(f)
    .flat()
    .find(([, y]) => y === 300)!;
  f.attackGroup(["A1", "A2", "A3"], "B2");
  f.step(180);
  const u = f.unit("A1");
  assert.equal(u.enemy, undefined);
  assert.equal(u.y, 300);
  assert.ok(Math.abs(u.x - crossing[0]) < 0.001);
  f.place("B6", 600, 310);
  f.step(100);
  assert.equal(u.enemy, "B6");
  assert.ok(f.inRange(u.id));
  f.stop("A1");
  assert.equal(u.sector, undefined);
});

test("a moving opponent changes sectors without dragging the rank sideways", () => {
  const f = singleRank();
  f.attackGroup(["A1", "A2", "A3"], "B1");
  f.move("B1", 540, 150);
  for (let i = 0; i < 150; i++) {
    f.step();
    assert.ok(Math.abs(f.unit("A1").y - 300) <= 52.5);
    assert.ok(f.unit("A2").y < 247.5);
  }
  assert.equal(f.unit("A1").enemy, undefined);
  assert.equal(f.unit("A1").y, 300);
  f.move("A1", 100, 100);
  f.step(300);
  assert.equal(f.unit("A1").x, 100);
  assert.equal(f.unit("A1").sector, undefined);
});

test("a lone defender cannot pull the wings through the line", () => {
  const f = singleRank();
  f.units = f.units.filter((u) => u.side === "A" || u.id === "B4");
  const rank = f.units.filter((u) => u.side === "A");
  f.attackGroup(
    rank.map((u) => u.id),
    "B4",
  );
  f.step(300);
  assert.deepEqual(
    rank.filter((u) => u.enemy).map((u) => u.id),
    ["A4"],
  );
  assert.ok(rank.every((u) => u.x < 540));
  assert.equal(new Set(rank.map((u) => u.y)).size, 5);
});

test("rotated ranks respect lateral limits and select the nearer opponent", () => {
  const f = singleRank();
  f.units = [];
  for (let i = 1; i <= 3; i++) {
    f.place("A" + i, 100 * i, 100);
    f.place("B" + i, 100 * i, 350);
  }
  f.place("B4", 200, 480);
  f.attackGroup(["A1", "A2", "A3"], "B4");
  f.step(180);
  for (let i = 1; i <= 3; i++) {
    const u = f.unit("A" + i);
    assert.equal(u.enemy, "B" + i);
    assert.equal(u.y, 274);
    assert.equal(u.x, 100 * i);
  }
});

test("a lone retreat cannot pull an attacker away from its attacking neighbors", () => {
  const f = singleRank();
  f.attackGroup(["A2", "A1", "A3"], "B1");
  f.step(80);
  f.move("B1", 880, 300);
  f.step(240);
  assert.equal(f.unit("A1").x, f.unit("A2").x + 76);
  assert.ok(!f.inRange("A1"));
  f.moveGroup(["B2", "B3"], 700, 300);
  f.step(200);
  assert.ok(f.unit("A1").x > 540);
});

test("contact triggers retaliation and reissuing orders cannot reset the cooldown", () => {
  const f = opponents([[76, 0]]);
  f.step();
  const a = f.unit("A1"),
    b = f.unit("B1");
  assert.ok(a.hp < 100 && a.hp === b.hp);
  const hp = a.hp;
  f.attack("A1", "B1");
  f.stop("A1");
  f.step(59);
  assert.equal(a.hp, hp);
  assert.equal(b.hp, hp);
  f.step();
  assert.ok(a.hp < hp && a.hp === b.hp);
  f.move("A1", 200, 300);
  const after = a.hp;
  f.step(180);
  assert.equal(a.hp, after);
  assert.equal(b.hp, after);
  assert.equal(b.x, 526);
});

test("equal lines exchange simultaneous hits and leave no stale front or targets", () => {
  for (const reverse of [false, true]) {
    const f = singleRank();
    if (reverse) f.units.reverse();
    f.attackGroup(["A1", "A2", "A3", "A4", "A5"], "B4");
    f.step(51);
    assert.ok(f.units.every((u) => u.hp === 100));
    f.step();
    for (let i = 1; i <= 5; i++) {
      const a = f.unit("A" + i),
        b = f.unit("B" + i);
      assert.ok(a.hp === b.hp && a.hp < 100);
      assert.equal(a.y, b.y);
    }
    f.step(600);
    assert.equal(f.units.length, 0);
    assert.deepEqual(traceFront(f), []);
    assert.deepEqual(f.influence(450, 300), { A: 0, B: 0 });
  }
});

test("a supported defender survives an isolated attack", () => {
  const f = singleRank();
  f.attack("A1", "B1");
  f.step(600);
  assert.ok(!f.units.some((u) => u.id === "A1"));
  assert.ok(f.unit("B1").hp > 0 && f.unit("B1").hp < 100);
  assert.equal(f.unit("B1").x, 540);
});

test("losing the clicked defender preserves the rank and exposes the next opponent", () => {
  const f = singleRank();
  f.place("B6", 630, 300);
  f.unit("B1").hp = 1;
  f.attackGroup(["A1", "A2", "A3"], "B1");
  f.step(52);
  assert.ok(!f.units.some((u) => u.id === "B1"));
  assert.equal(f.unit("A1").enemy, "B6");
  assert.equal(f.unit("A2").enemy, "B2");
  assert.equal(f.unit("A3").enemy, "B3");
  f.step(90);
  assert.equal(f.unit("A1").x, 540);
  assert.equal(f.unit("A1").y, 300);
  assert.ok(f.unit("B2").hp < 80);
});

test("a victorious unit holds gained ground when its sector clears", () => {
  const f = singleRank();
  f.unit("B1").hp = 1;
  f.attackGroup(["A1", "A2", "A3"], "B1");
  f.step(180);
  assert.equal(f.unit("A1").x, 464);
  assert.equal(f.unit("A1").enemy, undefined);
  f.place("B6", 530, 300);
  f.step();
  assert.equal(f.unit("A1").enemy, "B6");
  assert.ok(f.unit("B6").hp < 100);
});

test("a detached flanker changes the outcome without redirecting the main line", () => {
  const f = singleRank();
  f.move("A4", 430, 5);
  f.step(60);
  f.move("A4", 635, 5);
  f.step(110);
  f.move("A4", 600, 255);
  f.step(65);
  f.attackGroup(["A1", "A2", "A3", "A5"], "B1");
  f.step(60);
  assert.equal(f.unit("A2").enemy, "B2");
  assert.equal(f.unit("A3").enemy, "B3");
  assert.ok(f.unit("B2").hp < f.unit("B3").hp);
  f.step(540);
  assert.ok(
    f.units.filter((u) => u.side === "A").length >
      f.units.filter((u) => u.side === "B").length,
  );
  assert.ok(
    f.units.every((u) => !u.enemy || f.units.some((v) => v.id === u.enemy)),
  );
});

test("surround increases damage per hit at equal enemy distances", () => {
  const grouped = opponents([
    [60, 45],
    [60, -45],
  ]);
  const surrounded = opponents([
    [60, 45],
    [-60, -45],
  ]);
  grouped.step();
  surrounded.step();
  assert.ok(surrounded.unit("A1").hp < grouped.unit("A1").hp);
});

function checkClearance(f: Field) {
  for (const a of f.units)
    for (const b of f.units) {
      if (a.id < b.id)
        assert.ok(
          Math.hypot(a.x - b.x, a.y - b.y) >= 44 - 1e-7,
          a.id + " overlapped " + b.id,
        );
    }
}

test("a retreat through an allied line opens gaps and both ranks reform", () => {
  const f = singleRank();
  const blue = f.units.filter((u) => u.side === "A");
  const rows = blue.map((u) => u.y);
  const rear = blue.map((u, i) => {
    const id = "A" + (i + 6);
    f.place(id, 200, u.y);
    return f.unit(id);
  });
  f.moveGroup(
    blue.map((u) => u.id),
    80,
    300,
  );
  let maxShift = 0;
  for (let i = 0; i < 200; i++) {
    f.step();
    checkClearance(f);
    for (const [j, u] of rear.entries())
      maxShift = Math.max(maxShift, Math.hypot(u.x - 200, u.y - rows[j]));
  }
  assert.ok(maxShift > 0 && maxShift <= 24 + 1e-8);
  assert.deepEqual(
    rear.map((u) => [u.x, u.y]),
    rows.map((y) => [200, y]),
  );
  assert.deepEqual(
    blue.map((u) => [u.x, u.y]),
    rows.map((y) => [80, y]),
  );
});

test("teammates can exchange places deterministically and pass at the field edge", () => {
  function run(reverse: boolean, edge: boolean) {
    const f = singleRank();
    f.units = [];
    const y = edge ? 0 : 300;
    f.place("A1", 200, y);
    f.place("A2", 350, y);
    f.move("A1", 500, y);
    if (!edge) f.move("A2", 200, y);
    if (reverse) f.units.reverse();
    const history = [];
    for (let i = 0; i < 220; i++) {
      f.step();
      checkClearance(f);
      history.push(f.units.map((u) => [u.id, u.x, u.y]).sort());
    }
    assert.equal(f.unit("A1").x, 500);
    assert.equal(f.unit("A2").x, edge ? 350 : 200);
    return history;
  }
  assert.deepEqual(run(false, false), run(true, false));
  run(false, true);
});

test("defenders close a narrow gap, block movement, then release a retreat", () => {
  const f = opponents([
    [120, -52.5],
    [120, 52.5],
  ]);
  f.move("A1", 750, 300);
  for (let i = 0; i < 110; i++) {
    f.step();
    checkClearance(f);
  }
  const a = f.unit("A1");
  assert.ok(a.x < 570 && a.blocked && a.hp < 100);
  assert.ok(f.unit("B1").y > 247.5 && f.unit("B2").y < 352.5);
  assert.ok(f.unit("B1").y <= 263.5 && f.unit("B2").y >= 336.5);
  const health = a.hp;
  f.move("A1", 300, 300);
  f.step(160);
  assert.equal(a.hp, health);
  assert.equal(a.x, 300);
  assert.equal(a.blocked, undefined);
  assert.equal(f.unit("B1").y, 247.5);
  assert.equal(f.unit("B2").y, 352.5);
});

test("head-on enemies block each other, but a wide gap stays open", () => {
  const f = opponents([[120, 0]]);
  f.move("A1", 650, 300);
  f.move("B1", 350, 300);
  f.step(60);
  checkClearance(f);
  assert.equal(f.unit("A1").blocked, "B1");
  assert.equal(f.unit("B1").blocked, "A1");
  assert.equal(f.unit("A1").x, 488);
  assert.equal(f.unit("B1").x, 532);
  const g = opponents([
    [120, -72],
    [120, 72],
  ]);
  g.move("A1", 750, 300);
  g.step(180);
  assert.equal(g.unit("A1").x, 750);
  assert.equal(g.unit("B1").y, 228);
});

test("a blocked order resumes when the defender leaves", () => {
  const f = opponents([[120, 0]]);
  f.move("A1", 750, 300);
  f.step(60);
  assert.equal(f.unit("A1").blocked, "B1");
  f.move("B1", 570, 50);
  for (let i = 0; i < 180; i++) {
    f.step();
    checkClearance(f);
  }
  assert.equal(f.unit("A1").x, 750);
  assert.equal(f.unit("A1").blocked, undefined);
  assert.equal(f.unit("A1").target, undefined);
});

test("three mirrored battle groups per side are five across and two deep", () => {
  const f = new Field();
  assert.equal(f.units.length, 60);
  for (const side of ["A", "B"])
    for (const group of [1, 2, 3]) {
      const units = f.units.filter((u) => u.side === side && u.group === group);
      assert.equal(units.length, 10);
      assert.equal(f.groupOf(units[0].id).length, 10);
      assert.equal(new Set(units.map((u) => u.x)).size, 2);
      assert.equal(new Set(units.map((u) => u.y)).size, 5);
      for (const u of units) {
        const mirror = f.unit((side === "A" ? "B" : "A") + u.id.slice(1));
        assert.equal(mirror.y, u.y);
        assert.equal(mirror.x + u.x, width);
        assert.equal(units.filter((v) => u.y === v.y).length, 2);
      }
    }
  assert.equal(traceFront(f).length, 200);
  assert.ok(
    traceFront(f)
      .flat()
      .every(([x]) => Math.abs(x - 450) < 1e-6),
  );
});

test("a group can move as a block while the other wings hold", () => {
  const f = new Field();
  const ids = f.groupOf("B17");
  const before = f.units.map((u) => [u.x, u.y]);
  f.moveGroup(ids, 681, 300);
  f.step(120);
  assert.deepEqual(
    f.units.map((u) => [u.x, u.y]),
    before.map(([x, y], i) => [x + (ids.includes(f.units[i].id) ? 100 : 0), y]),
  );
});

test("all 15 files advance in parallel and the second rank fills losses", () => {
  for (const side of ["A", "B"]) {
    const f = new Field();
    const other = side === "A" ? "B" : "A";
    const team = f.units.filter((u) => u.side === side);
    const rows = team.map((u) => u.y);
    f.attackGroup(
      team.map((u) => u.id),
      other + "30",
    );
    f.step(200);
    assert.deepEqual(
      team.map((u) => u.y),
      rows,
    );
    assert.equal(team.filter((u) => f.engagedWith(u)).length, 15);
    for (const group of [0, 10, 20])
      for (let i = 1; i <= 5; i++) {
        const front = f.unit(side + (group + i)),
          rear = f.unit(side + (group + i + 5));
        assert.ok(front.hp < 100 && rear.hp === 100);
        assert.equal(front.enemy, other + (group + i));
        assert.ok(Math.abs(front.x - rear.x) >= 29);
      }
    f.unit(side + "13").hp = 1;
    f.step(90);
    assert.equal(f.groupOf(side + "18").length, 9);
    assert.ok(f.engagedWith(f.unit(side + "18")));
    assert.equal(f.unit(side + "18").y, 300);
  }
});

test("a single file takes its facing from the group and advances together", () => {
  const f = new Field();
  f.attackGroup(["A13", "A18"], "B13");
  f.step(180);
  assert.ok(f.inRange("A13"));
  assert.equal(f.unit("A18").sector?.leader, "A13");
  assert.equal(f.unit("A18").y, 300);
  assert.ok(f.unit("A18").x > 500);
  assert.equal(f.unit("A12").x, 334);
});

test("reform brings a scattered group together locally and preserves other orders", () => {
  const f = new Field();
  const ids = f.groupOf("A13");
  f.move("A1", 120, 110);
  const points = [
    [100, 300],
    [180, 280],
    [310, 270],
    [290, 200],
    [210, 370],
    [270, 400],
    [185, 215],
    [260, 240],
    [145, 360],
    [245, 310],
  ];
  ids.forEach((id, i) => f.place(id, points[i][0], points[i][1]));
  const center = points.reduce((s, [x]) => s + x, 0) / 10;
  const centerY = points.reduce((s, [, y]) => s + y, 0) / 10;
  const forward = frontFacing(traceFront(f), { x: center, y: centerY }, "A");
  assert.deepEqual(f.reform(ids), ids);
  const slots = ids.map((id) => f.unit(id).target!);
  const along = (p: { x: number; y: number }) =>
    (p.x - center) * forward.x + (p.y - centerY) * forward.y;
  const across = (p: { x: number; y: number }) =>
    -(p.x - center) * forward.y + (p.y - centerY) * forward.x;
  assert.equal(new Set(slots.map((p) => Math.round(along(p)))).size, 2);
  assert.equal(new Set(slots.map((p) => Math.round(across(p)))).size, 5);
  assert.ok(slots.every((p) => Math.abs(Math.abs(along(p)) - 15) < 1e-8));
  for (let i = 0; i < 250; i++) {
    f.step();
    for (const id of ids)
      for (const other of ids)
        if (id < other) {
          const a = f.unit(id),
            b = f.unit(other);
          assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 17.6 - 1e-8);
        }
  }
  assert.deepEqual(
    ids.map((id) => {
      const { x, y } = f.unit(id);
      return { x, y };
    }),
    slots,
  );
  assert.equal(f.unit("A1").x, 120);
  assert.equal(f.unit("B13").x, 566);
});

test("reform fills a shortened front rank first", () => {
  const f = new Field();
  f.units = f.units.filter(
    (u) =>
      !["B1", "B2", "B3", "B21", "B22", "B23", "B24", "B25", "B26"].includes(
        u.id,
      ),
  );
  const front = traceFront(f);
  const axes = ["B4"].map((id) => {
    const members = f.groupOf(id).map((id) => f.unit(id));
    const center = {
      x: members.reduce((sum, u) => sum + u.x, 0) / members.length,
      y: members.reduce((sum, u) => sum + u.y, 0) / members.length,
    };
    return frontFacing(front, center, "B");
  });
  const ids = f.reform(f.groupOf("B4"));
  assert.equal(ids.length, 7);
  f.step(160);
  const first = f.groupOf("B4").map((id) => f.unit(id));
  assert.equal(
    first.filter((u) => Math.abs(u.x * axes[0].x + u.y * axes[0].y -
      Math.max(...first.map((v) => v.x * axes[0].x + v.y * axes[0].y))) < 1e-8).length,
    5,
  );
  assert.ok(first.every((u) => u.y < 200));
  assert.equal(f.unit("B27").target, undefined);
  const before = ids.map((id) => [f.unit(id).x, f.unit(id).y]);
  f.step(20);
  assert.deepEqual(
    ids.map((id) => [f.unit(id).x, f.unit(id).y]),
    before,
  );
});

test("reform follows horizontal and diagonal fronts for both sides, including casualties", () => {
  for (const angle of [Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
    for (const count of [10, 7, 30]) {
      const f = new Field();
      f.units = [];
      const forward = { x: Math.cos(angle), y: Math.sin(angle) };
      for (const side of ["A", "B"] as const) {
        const sign = side === "A" ? 1 : -1;
        const files = Math.max(5, Math.ceil(count / 2));
        for (let i = 0; i < count; i++) {
          const rear = i >= files;
          const size = rear ? count - files : files;
          const along = -sign * (110 + (rear ? 30 : 0));
          const across = 26 * ((i % files) - (size - 1) / 2);
          const id = side + (i + 1);
          f.place(id, 450 + forward.x * along - forward.y * across,
            300 + forward.y * along + forward.x * across);
          f.unit(id).group = 1;
        }
      }
      f.reform(f.groupOf("A1"));
      f.reform(f.groupOf("B1"));
      for (const side of ["A", "B"] as const) {
        const sign = side === "A" ? 1 : -1;
        const members = f.units.filter((u) => u.side === side);
        const destinations = members.map((u) => u.target ?? u);
        const depths = destinations.map((p) =>
          Math.round(sign * (p.x * forward.x + p.y * forward.y) * 1e4) / 1e4);
        const ranks = [...new Set(depths)].sort((a, b) => b - a);
        assert.equal(ranks.length, 2);
        assert.ok(Math.abs(ranks[0] - ranks[1] - 30) < 1e-3);
        const files = Math.max(5, Math.ceil(count / 2));
        assert.equal(depths.filter((d) => d === ranks[0]).length, files);
        assert.equal(depths.filter((d) => d === ranks[1]).length, count - files);
        for (const axis of ["x", "y"] as const) {
          assert.ok(Math.abs(destinations.reduce((s, p) => s + p[axis], 0) -
            members.reduce((s, p) => s + p[axis], 0)) < 1e-6);
        }
      }
    }
  }
});

test("reform turns existing vertical ranks to a horizontal front", () => {
  const f = new Field();
  f.units = f.units.filter((u) => u.group === 2);
  for (const u of f.units) {
    const x = u.side === "A" ? u.x + 131 : u.x - 131;
    const y = u.side === "A" ? u.y - 150 : 750 - u.y;
    f.place(u.id, x, y);
  }
  f.reform(f.groupOf("A13"));
  f.reform(f.groupOf("B13"));
  for (const side of ["A", "B"] as const) {
    const slots = f.units.filter((u) => u.side === side).map((u) => u.target!);
    assert.equal(new Set(slots.map((p) => Math.round(p.x))).size, 5);
    assert.equal(new Set(slots.map((p) => Math.round(p.y))).size, 2);
    assert.ok(slots.every((p) => p.y < 250 === (side === "A")));
  }
  f.step(200);
  assert.ok(f.units.every((u) => !u.target));
});

test("reform without an opposing front uses the original facing", () => {
  const f = new Field();
  f.units = f.units.filter((u) => u.side === "B" && u.group === 2);
  f.place("B13", 700, 350);
  f.reform(f.groupOf("B13"));
  const slots = f.units.map((u) => u.target ?? u);
  assert.equal(new Set(slots.map((p) => p.x)).size, 2);
  assert.equal(new Set(slots.map((p) => p.y)).size, 5);
});

test("separate reform orders can follow different local sections of a bent front", () => {
  const f = new Field();
  f.units = [];
  for (const group of [1, 2]) {
    for (const side of ["A", "B"] as const) {
      for (let i = 0; i < 10; i++) {
        const sign = side === "A" ? 1 : -1;
        const along = -sign * (80 + (i >= 5 ? 30 : 0));
        const across = 26 * ((i % 5) - 2);
        const id = side + ((group - 1) * 10 + i + 1);
        // One sector fights left-to-right, the other top-to-bottom.
        f.place(id, group === 1 ? 220 + along : 680 + across,
          group === 1 ? 150 + across : 450 + along);
        f.unit(id).group = group;
      }
    }
  }
  for (const id of ["A1", "B1", "A11", "B11"]) f.reform(f.groupOf(id));
  for (const id of ["A1", "B1", "A11", "B11"]) {
    const members = f.groupOf(id).map((id) => f.unit(id));
    const axis = members[0].group === 1 ? "x" : "y";
    const depths = members.map((u) => Math.round(u.target![axis] * 100) / 100);
    const ranks = [...new Set(depths)].sort((a, b) => a - b);
    assert.equal(ranks.length, 2);
    assert.ok(Math.abs(ranks[1] - ranks[0] - 30) < 0.01);
  }
});

test("F merges selected formations into one wider group that moves and attacks together", () => {
  for (const count of [20, 30]) {
    const f = new Field();
    const ids = f.units.filter((u) => u.side === "A").slice(0, count).map((u) => u.id);
    const untouched = f.units.filter((u) => !ids.includes(u.id));
    const before = JSON.stringify(untouched);
    assert.deepEqual(f.reform(ids), ids);
    assert.equal(new Set(ids.map((id) => f.unit(id).group)).size, 1);
    assert.deepEqual(new Set(f.groupOf(ids[0])), new Set(ids));
    assert.equal(JSON.stringify(untouched), before);
    const slots = ids.map((id) => f.unit(id).target ?? f.unit(id));
    assert.equal(new Set(slots.map((p) => p.x)).size, 2);
    assert.equal(new Set(slots.map((p) => p.y)).size, count / 2);
    assert.equal(new Set(slots.map((p) => `${p.x},${p.y}`)).size, count);
    f.step(400);
    for (const [i, id] of ids.entries()) {
      assert.equal(f.unit(id).x, slots[i].x);
      assert.equal(f.unit(id).y, slots[i].y);
      assert.equal(f.unit(id).target, undefined);
    }
    const group = f.unit(ids[0]).group;
    f.reform(ids);
    assert.equal(f.unit(ids[0]).group, group);
    f.moveGroup(f.groupOf(ids[0]), 220, 300);
    f.step(200);
    assert.ok(ids.every((id) => !f.unit(id).target));
    f.attackGroup(f.groupOf(ids[0]), "B13");
    assert.ok(ids.every((id) => f.unit(id).sector));
    assert.equal(ids.filter((id) => f.unit(id).sector?.leader).length, count / 2);
  }
});

test("F uses only selected members and leaves the remaining groups and orders intact", () => {
  const f = new Field();
  f.move("A2", 170, 100);
  f.attack("A12", "B12");
  const ids = ["A1", "A6", "A11", "A16"];
  const others = f.units.filter((u) => !ids.includes(u.id));
  const before = JSON.stringify(others);
  assert.deepEqual(f.reform([...ids, "A1"]), ids);
  assert.deepEqual(new Set(f.groupOf("A1")), new Set(ids));
  assert.equal(f.groupOf("A2").length, 8);
  assert.equal(f.groupOf("A12").length, 8);
  assert.equal(JSON.stringify(others), before);
  f.reform(["A2"]);
  assert.deepEqual(f.groupOf("A2"), ["A2"]);
  assert.deepEqual(new Set(f.groupOf("A1")), new Set(ids));
});

test("formation slots scale beyond ten with no overlaps and deterministic assignment", () => {
  for (const count of [1, 2, 4, 7, 11, 19, 31, 40]) {
    const a = new Field();
    a.units = [];
    for (let i = 0; i < count; i++)
      a.place("A" + (i + 1), 100 + 30 * Math.floor(i / 13), 100 + 30 * (i % 13));
    const b = new Field();
    b.units = structuredClone(a.units).reverse();
    const ids = a.units.map((u) => u.id);
    a.reform(ids);
    b.reform(ids.slice().reverse());
    const slots = ids.map((id) => a.unit(id).target ?? a.unit(id));
    const files = Math.min(count, Math.max(5, Math.ceil(count / 2)));
    assert.equal(new Set(slots.map((p) => p.x)).size, count > files ? 2 : 1);
    assert.equal(new Set(slots.map((p) => p.y)).size, files + (count > files && count % 2 ? count - files : 0));
    for (const id of ids) assert.deepEqual(a.unit(id), b.unit(id));
    for (const p of slots) {
      assert.ok(p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height);
      for (const other of slots)
        if (p !== other) assert.ok(Math.hypot(p.x - other.x, p.y - other.y) >= 26 - 1e-8);
    }
  }
});

test("empty reform is a no-op and mixed teams cannot merge", () => {
  const f = new Field();
  const before = JSON.stringify(f.units);
  assert.deepEqual(f.reform([]), []);
  assert.throws(() => f.reform(["A1", "B1"]), /one team/);
  assert.equal(JSON.stringify(f.units), before);
});
