import { createFrameClock } from "./clock";
import test from "node:test";
import assert from "node:assert/strict";
import { Field, width, height } from "./sim";
import { traceFront } from "./front";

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
  const f = new Field();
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
  const f = new Field();
  f.place("A1", 608, 253);
  f.place("A2", 678, 144);
  f.place("A3", 576, 453);
  f.place("A4", 464, 29);
  f.place("A5", 388, 547);
  return f;
}

test("equal lines hold a centered front with neutral flanks", () => {
  const f = new Field();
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
  const f = new Field();
  for (const id of ["A1", "B1"]) {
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
  for (const f of [new Field(), opponents(), supported(), splitLine()]) {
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
  const f = new Field();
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
  const f = new Field();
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
  const f = new Field();
  f.move("A1", 400, 300);
  for (const time of [100, 99, 109, 119, 1119]) f.step(ticks(time));
  assert.equal(f.ticks, 7);
  assert.equal(f.unit("A1").x, 374);
});

test("group moves keep offsets when the destination is near an edge", () => {
  const f = new Field();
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
  const f = new Field();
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
    const f = new Field();
    if (reverse) f.units.reverse();
    f.attack("A1", "B1");
    f.attack("B1", "A1");
    f.step(100);
    return [f.unit("A1").x, f.unit("B1").x];
  };
  assert.deepEqual(run(true), run(false));
  assert.deepEqual(run(true), [412, 488]);
});
