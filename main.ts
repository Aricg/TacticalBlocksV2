import { advanceLimit } from "./line";
import { createFrameClock } from "./clock";
import { traceFront, columns, rows } from "./front";
import { Field, width, height, maxHealth } from "./sim";
const field = new Field();
const el = (id: string) => document.getElementById(id)!;
const canvas = document.querySelector("canvas")!,
  c = canvas.getContext("2d")!;
c.scale(1.5, 1.5);
const colors = { A: "#57bdff", B: "#ff856b" };
const groupLabel = (group: number) =>
  ["I", "II", "III"][group - 1] ?? String(group);
let selected = ["A13"];
Object.assign(window, { field });
const map = document.createElement("canvas");
map.width = columns + 1;
map.height = rows + 1;
const ctx = map.getContext("2d")!,
  pixels = ctx.createImageData(map.width, map.height);
let front = new Path2D();
function overlay() {
  front = new Path2D();
  for (const [[x, y], [u, v]] of traceFront(field, pixels.data)) {
    front.moveTo(x, y);
    front.lineTo(u, v);
  }
  ctx.putImageData(pixels, 0, 0);
}
function arc(x: number, y: number, r: number) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
}
const risk = (v: number) =>
  v < 28 ? "#67edbb" : v < 50 ? "#ffd366" : v < 70 ? "#ff944d" : "#ff546a";
const standards: (Position & { id: string })[] = [];
function standardAt(p: Position) {
  return standards.find(
    (s) => Math.abs(s.x - p.x) <= 15 && Math.abs(s.y - p.y) <= 10,
  );
}
function drawField() {
  standards.length = 0;
  c.fillStyle = "#101924";
  c.fillRect(0, 0, width, height);
  c.drawImage(map, 0.5, 0.5, columns, rows, 0, 0, width, height);
  c.fillStyle = "#ffffff22";
  for (let x = 15; x < width; x += 30)
    for (let y = 15; y < height; y += 30) c.fillRect(x, y, 1.5, 1.5);
  c.strokeStyle = "#ecf5ff";
  c.lineWidth = 2;
  c.lineCap = "round";
  c.stroke(front);
  // Small standards sit behind each group while it remains together.
  for (const side of ["A", "B"] as const) {
    const groups = new Set(
      field.units.filter((u) => u.side === side).map((u) => u.group),
    );
    for (const group of groups) {
      if (group === undefined) continue;
      const members = field.units.filter(
        (u) => u.side === side && u.group === group,
      );
      if (members.length < 2) continue;
      const direction = side === "A" ? 1 : -1;
      const x =
        (direction === 1 ? Math.min : Math.max)(...members.map((u) => u.x)) -
        direction * 32;
      const y = members.reduce((sum, u) => sum + u.y, 0) / members.length;
      const centerX = members.reduce((sum, u) => sum + u.x, 0) / members.length;
      const halfWidth = 13 * (Math.max(5, Math.ceil(members.length / 2)) - 1);
      const radius = Math.hypot(15, halfWidth) + 30;
      if (
        members.some((u) => Math.hypot(centerX - u.x, y - u.y) > radius) ||
        field.units.some((u) => Math.hypot(x - u.x, y - u.y) < 22)
      )
        continue;
      standards.push({ x, y, id: members[0].id });
      c.save();
      c.translate(x, y);
      c.fillStyle = colors[side];
      c.globalAlpha = members.some((u) => selected.includes(u.id)) ? 1 : 0.72;
      c.beginPath();
      c.moveTo(-direction * 13, -9);
      c.lineTo(direction * 9, -9);
      c.lineTo(direction * 15, 0);
      c.lineTo(direction * 9, 9);
      c.lineTo(-direction * 13, 9);
      c.lineTo(-direction * 9, 0);
      c.fill();
      c.fillStyle = "#09111e";
      c.textAlign = "center";
      c.font = "bold 11px system-ui";
      c.fillText(groupLabel(group), direction, 4);
      c.restore();
    }
  }
  const marked = new Set<string>();
  for (const u of field.units) {
    if (
      u.sector?.leader &&
      field.units.some((v) => v.id === u.sector?.leader && v.sector)
    )
      continue;
    const target = u.enemy
      ? field.unit(u.enemy)
      : (u.sector?.front ?? u.target);
    if (
      !target ||
      (u.sector && !u.enemy && Math.hypot(u.x - target.x, u.y - target.y) < 1)
    )
      continue;
    c.strokeStyle = u.enemy ? "#ff657b" : colors[u.side];
    c.lineWidth = 1.25;
    c.setLineDash([3, 4]);
    c.beginPath();
    c.moveTo(u.x, u.y);
    c.lineTo(target.x, target.y);
    c.stroke();
    c.setLineDash([]);
    if (u.enemy) marked.add(u.enemy);
    else {
      arc(target.x, target.y, 3);
      c.stroke();
    }
  }
  for (const { id, x, y, side, hp } of field.units) {
    if (marked.has(id)) {
      c.strokeStyle = "#ff657b";
      c.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.arc(x, y, 12, ((i + 0.25) * Math.PI) / 2, ((i + 0.75) * Math.PI) / 2);
        c.stroke();
      }
    }
    if (selected.includes(id)) {
      arc(x, y, 11);
      c.strokeStyle = "white";
      c.lineWidth = 1.5;
      c.stroke();
    }
    arc(x, y, 7.8);
    c.lineWidth = 2;
    c.strokeStyle = risk(field.exposure(id).total);
    c.stroke();
    arc(x, y, 5.8);
    c.fillStyle = colors[side];
    c.fill();
    if (hp < maxHealth) {
      c.fillStyle = "#09111e";
      c.fillRect(x - 10, y - 14, 20, 4);
      c.fillStyle = risk(100 - hp);
      c.fillRect(x - 9, y - 13, (18 * hp) / maxHealth, 2);
    }
  }
  for (const hit of field.hits) {
    const age = (field.ticks - hit.tick) / 30;
    c.globalAlpha = 1 - age * age;
    c.strokeStyle = hit.defeated ? "#ff856b" : "#fff";
    c.lineWidth = 2;
    arc(hit.x, hit.y, 6 + age * 7);
    c.stroke();
    if (
      field.hits.length > 4 &&
      !(selected.length === 1 && selected[0] === hit.id)
    ) {
      c.globalAlpha = 1;
      continue;
    }
    c.font = "bold 11px monospace";
    c.textAlign = "center";
    c.fillStyle = "#fff";
    c.fillText("−" + hit.damage, hit.x, hit.y - 17 - 10 * age);
    c.globalAlpha = 1;
  }
  if (box && isBox(box.start, box.end)) {
    const { start, end } = box;
    c.beginPath();
    c.rect(start.x, start.y, end.x - start.x, end.y - start.y);
    c.fillStyle = "#77e3c222";
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = "#77e3c2";
    c.stroke();
  }
}
function drawInspector() {
  el("details").hidden = !selected.length;
  el("formation").hidden = !selected.length;
  if (!selected.length) {
    el("unit").textContent = "No selection";
    el("unit").style.color = "";
    el("order").textContent = "Click a unit or drag a selection box.";
    return;
  }
  const u = field.unit(selected[0]);
  const count = selected.length > 1 ? selected.length + " selected · " : "";
  function status(id: string) {
    const unit = field.unit(id);
    if (unit.blocked) return "Blocked";
    if (field.engagedWith(unit)) return "Fighting";
    if (unit.home) return "Making room";
    if (
      unit.sector?.leader &&
      field.units.some((v) => v.id === unit.sector?.leader && v.sector)
    )
      return "Supporting";
    if (!unit.sector) return unit.target ? "Moving" : "Idle";
    const goal = unit.enemy ? field.unit(unit.enemy) : unit.sector.front;
    if (
      Math.hypot(unit.x - goal.x, unit.y - goal.y) < 1 ||
      advanceLimit(unit, field.units, goal) < 1e-8
    )
      return "Holding";
    return "Advancing";
  }
  const states = selected.map(status);
  const detail =
    selected.length === 1
      ? u.blocked
        ? "Blocked by " + u.blocked
        : states[0] +
          " " +
          (field.engagedWith(u)?.id ??
            (states[0] === "Supporting" ? u.sector?.leader : u.enemy) ??
            "")
      : [...new Set(states)]
          .map(
            (state) =>
              states.filter((s) => s === state).length +
              " " +
              state.toLowerCase(),
          )
          .join(" · ");
  el("order").textContent = count + detail;
  el("health").textContent = u.hp + " / " + maxHealth;
  el("hp").style.width = (100 * u.hp) / maxHealth + "%";
  el("damage").textContent =
    "Takes " +
    field.damageAgainst(u.id) +
    " damage per hit at current exposure.";
  const { total, isolation, proximity, surround } = field.exposure(u.id);
  const { A, B } = field.influence(u.x, u.y);
  const color = risk(total);
  el("unit").textContent =
    `● ${u.id}   ·   ${Math.round(u.x)}, ${Math.round(u.y)}`;
  el("unit").style.color = colors[u.side];
  el("formation").textContent =
    u.group && selected.every((id) => field.unit(id).group === u.group)
      ? "Group " + groupLabel(u.group)
      : "";
  el("score").innerHTML =
    `<strong style="color:${color}">${Math.round(total)}</strong> / 100`;
  el("values").textContent = `Blue ${A.toFixed(2)}   /   Coral ${B.toFixed(2)}`;
  const bars = {
    Isolation: isolation,
    Proximity: proximity,
    Surround: surround,
  };
  el("bars").innerHTML = Object.entries(bars)
    .map(
      ([label, n]) => `
    <div class="row">${label}<span>+${n.toFixed(1)}</span></div>
    <i><div style="background:${color};width:${(100 * n) / 35}%"></div></i>`,
    )
    .join("");
}
let previous = "";
let lastUnits = "";
function draw() {
  selected = selected.filter((id) => field.units.some((u) => u.id === id));
  const units = JSON.stringify(field.units);
  const key =
    units +
    JSON.stringify([selected, box, field.hits.length ? field.ticks : null]);
  if (key === previous) return;
  if (units !== lastUnits) overlay();
  lastUnits = units;
  previous = key;
  const blue = field.units.filter((u) => u.side === "A").length;
  const coral = field.units.length - blue;
  el("blue").textContent = String(blue);
  el("coral").textContent = String(coral);
  el("battle").textContent =
    blue && coral
      ? "Units fight automatically in range"
      : (blue ? "Blue wins" : coral ? "Coral wins" : "Draw") +
        " · Reload to play again";
  drawField();
  drawInspector();
}
type Position = { x: number; y: number };
let box:
  | { start: Position; end: Position; pointer: number; shift: boolean }
  | undefined;
function point(e: MouseEvent) {
  const r = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(width, ((e.clientX - r.left) * width) / r.width)),
    y: Math.max(0, Math.min(height, ((e.clientY - r.top) * height) / r.height)),
  };
}
function hitAt(p: Position) {
  const distance = (u: Position) => Math.hypot(p.x - u.x, p.y - u.y);
  return field.units
    .filter((u) => distance(u) <= 12)
    .sort((a, b) => distance(a) - distance(b))[0];
}
function isBox(a: Position, b: Position) {
  return Math.hypot(a.x - b.x, a.y - b.y) > 5;
}
function select(start: Position, end: Position, shift: boolean) {
  const hit = hitAt(start);
  const drag = isBox(start, end);
  if (!drag) {
    const standard = standardAt(start);
    if (standard) {
      const group = field.groupOf(standard.id);
      selected =
        shift && selected[0]?.[0] === standard.id[0]
          ? [...new Set([...selected, ...group])]
          : group;
      return;
    }
    if (!hit) {
      if (!shift) selected = [];
      return;
    }
    if (!shift || selected[0]?.[0] !== hit.side) selected = [hit.id];
    else if (selected.includes(hit.id))
      selected = selected.filter((id) => id !== hit.id);
    else selected.push(hit.id);
    return;
  }
  const inside = field.units.filter(
    (u) =>
      (u.x - start.x) * (u.x - end.x) <= 0 &&
      (u.y - start.y) * (u.y - end.y) <= 0,
  );
  const current = selected[0]?.[0];
  const side =
    (shift && current) ||
    hit?.side ||
    inside.find((u) => u.side === current)?.side ||
    inside[0]?.side;
  const ids = inside.filter((u) => u.side === side).map((u) => u.id);
  selected = shift ? [...new Set([...selected, ...ids])] : ids;
}
canvas.ondblclick = (e) => {
  const hit = hitAt(point(e));
  if (hit) selected = field.groupOf(hit.id);
};
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onpointerdown = (e) => {
  const p = point(e);
  if (e.button === 2) {
    e.preventDefault();
    if (!selected.length || box) return;
    const badge = standardAt(p);
    const hit = badge ? field.unit(badge.id) : hitAt(p);
    if (hit && hit.side !== field.unit(selected[0]).side) {
      field.attackGroup(selected, hit.id);
    } else if (!hit) field.moveGroup(selected, p.x, p.y);
  } else if (e.button === 0 && !box) {
    box = { start: p, end: p, pointer: e.pointerId, shift: e.shiftKey };
    canvas.setPointerCapture(e.pointerId);
  }
};
canvas.onpointermove = (e) => {
  const p = point(e);
  if (box?.pointer === e.pointerId) box.end = p;
  const badge = standardAt(p);
  const hit = badge ? field.unit(badge.id) : hitAt(p);
  canvas.style.cursor = hit
    ? selected.length && field.unit(selected[0]).side !== hit.side
      ? "crosshair"
      : "pointer"
    : "default";
};
canvas.onpointerup = (e) => {
  if (box?.pointer !== e.pointerId) return;
  select(box.start, point(e), box.shift);
  box = undefined;
};
canvas.onlostpointercapture = canvas.onpointercancel = (e) => {
  if (box?.pointer === e.pointerId) box = undefined;
};
window.onkeydown = (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === "Escape") {
    box = undefined;
    selected = [];
  }
  if (e.key.toLowerCase() === "f" && !e.repeat && !box)
    selected = field.reform(selected);
  if (e.key.toLowerCase() === "s") for (const id of selected) field.stop(id);
};
draw();
const frameTicks = createFrameClock();
function frame(now: number) {
  field.step(frameTicks(now));
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
