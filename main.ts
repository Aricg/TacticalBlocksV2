import { createFrameClock } from "./clock";
import { traceFront, columns, rows } from "./front";
import { Field, width, height } from "./sim";
const field = new Field();
const el = (id: string) => document.getElementById(id)!;
const canvas = document.querySelector("canvas")!,
  c = canvas.getContext("2d")!;
c.scale(1.5, 1.5);
const colors = { A: "#57bdff", B: "#ff856b" };
let selected = ["A1"];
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
function drawField() {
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
  const marked = new Set<string>();
  for (const u of field.units) {
    const target = u.enemy ? field.unit(u.enemy) : u.target;
    if (!target) continue;
    c.strokeStyle = u.enemy ? "#ff657b" : colors[u.side];
    c.lineWidth = 2;
    c.setLineDash([5, 5]);
    c.beginPath();
    c.moveTo(u.x, u.y);
    c.lineTo(target.x, target.y);
    c.stroke();
    c.setLineDash([]);
    if (u.enemy) marked.add(u.enemy);
    else {
      arc(target.x, target.y, 5);
      c.stroke();
    }
  }
  for (const { id, x, y, side } of field.units) {
    if (marked.has(id)) {
      c.strokeStyle = "#ff657b";
      c.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.arc(x, y, 32, ((i + 0.25) * Math.PI) / 2, ((i + 0.75) * Math.PI) / 2);
        c.stroke();
      }
    }
    if (selected.includes(id)) {
      arc(x, y, 27);
      c.strokeStyle = "white";
      c.lineWidth = 1.5;
      c.stroke();
    }
    arc(x, y, 20);
    c.lineWidth = 4;
    c.strokeStyle = risk(field.exposure(id).total);
    c.stroke();
    arc(x, y, 15);
    c.fillStyle = colors[side];
    c.fill();
    c.fillStyle = "#081522";
    c.font = "bold 12px monospace";
    c.textAlign = "center";
    c.fillText(id, x, y + 4);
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
  if (!selected.length) {
    el("unit").textContent = "No selection";
    el("unit").style.color = "";
    el("order").textContent = "Click a unit or drag a selection box.";
    return;
  }
  const u = field.unit(selected[0]);
  const count = selected.length > 1 ? selected.length + " selected · " : "";
  const action = u.enemy
    ? "Attack " +
      u.enemy +
      (field.inRange(u.id) ? " · In range" : " · Pursuing")
    : u.target
      ? "Moving"
      : "Idle";
  el("order").textContent = count + action;
  const { total, isolation, proximity, surround } = field.exposure(u.id);
  const { A, B } = field.influence(u.x, u.y);
  const color = risk(total);
  el("unit").textContent =
    `● ${u.id}   ·   ${Math.round(u.x)}, ${Math.round(u.y)}`;
  el("unit").style.color = colors[u.side];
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
  const units = JSON.stringify(field.units);
  const key = units + JSON.stringify([selected, box]);
  if (key === previous) return;
  if (units !== lastUnits) overlay();
  lastUnits = units;
  previous = key;
  drawField();
  drawInspector();
}
type Position = { x: number; y: number };
let box:
  | { start: Position; end: Position; pointer: number; shift: boolean }
  | undefined;
function point(e: PointerEvent) {
  const r = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(width, ((e.clientX - r.left) * width) / r.width)),
    y: Math.max(0, Math.min(height, ((e.clientY - r.top) * height) / r.height)),
  };
}
function hitAt(p: Position) {
  const distance = (u: Position) => Math.hypot(p.x - u.x, p.y - u.y);
  return field.units
    .filter((u) => distance(u) <= 24)
    .sort((a, b) => distance(a) - distance(b))[0];
}
function isBox(a: Position, b: Position) {
  return Math.hypot(a.x - b.x, a.y - b.y) > 5;
}
function select(start: Position, end: Position, shift: boolean) {
  const hit = hitAt(start);
  const drag = isBox(start, end);
  if (!drag) {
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
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onpointerdown = (e) => {
  const p = point(e);
  if (e.button === 2) {
    e.preventDefault();
    if (!selected.length || box) return;
    const hit = hitAt(p);
    if (hit && hit.side !== field.unit(selected[0]).side) {
      for (const id of selected) field.attack(id, hit.id);
    } else if (!hit) field.moveGroup(selected, p.x, p.y);
  } else if (e.button === 0 && !box) {
    box = { start: p, end: p, pointer: e.pointerId, shift: e.shiftKey };
    canvas.setPointerCapture(e.pointerId);
  }
};
canvas.onpointermove = (e) => {
  const p = point(e);
  if (box?.pointer === e.pointerId) box.end = p;
  const hit = hitAt(p);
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
