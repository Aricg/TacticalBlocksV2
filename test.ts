import { createFrameClock } from "./clock";
import test from "node:test";
import assert from "node:assert/strict";
import { Field } from "./sim";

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
  const a = new Field("Isolated").exposure("A1"),
    b = new Field("Supported").exposure("A1");
  assert.equal(a.enemies, b.enemies);
  assert.ok(a.total > b.total + 15);
});
test("same four distances, different bearings", () => {
  const a = new Field("One side"),
    b = new Field("Surrounded");
  for (const f of [a, b])
    assert.deepEqual(
      f.units.slice(1).map((u) => Math.hypot(u.x - 450, u.y - 300)),
      [100, 100, 100, 100],
    );
  assert.ok(b.exposure("A1").total > a.exposure("A1").total + 15);
});
test("withdrawal restores baseline continuously and replays exactly", () => {
  const f = new Field("Recovery");
  const run = () =>
    Array.from({ length: 86 }, () => {
      const n = f.exposure("A1").total;
      f.step();
      return n;
    });
  const scores = run();
  assert.ok(scores[0] > 80);
  assert.ok(scores.every((n, i) => !i || n <= scores[i - 1]));
  assert.equal(scores.at(-1), 35);
  f.reset();
  assert.deepEqual(run(), scores);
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

import { traceFront } from "./front";
import { width, height, scenarios } from "./sim";

test("zero influence still gives a continuous centered front and transparent overlay", () => {
  const f = new Field("Isolated");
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
  for (const preset of scenarios) {
    const ends = new Set<string>();
    const segments = traceFront(new Field(preset));
    // One side only had a detached empty loop to the left of A1.
    if (
      preset === "One side" ||
      preset === "Surrounded" ||
      preset === "Recovery"
    ) {
      assert.equal(segments.length, 0, preset);
      continue;
    }
    assert.ok(segments.length > 0, preset);
    for (const [x, y] of segments.flat()) {
      if (x === 0 || x === width || y === 0 || y === height) continue;
      const key = x.toFixed(8) + "," + y.toFixed(8);
      if (!ends.delete(key)) ends.add(key);
    }
    assert.equal(ends.size, 0, preset);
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
  const f = new Field("Split line");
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
    const f = new Field("Recovery");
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
