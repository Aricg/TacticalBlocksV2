import { traceFront, columns, rows } from "./front";
import { Field, scenarios, width, height } from "./sim";
const field = new Field();
const el = (id: string) => document.getElementById(id)!;
const canvas = document.querySelector("canvas")!,
  c = canvas.getContext("2d")!;
c.scale(1.5, 1.5);
const colors = { A: "#57bdff", B: "#ff856b" };
let selected = "A1",
  paused = false;
function pause(value: boolean) {
  paused = value;
  el("pause").textContent = value ? "▶ Play" : "Ⅱ  Pause";
}
el("pause").onclick = () => pause(!paused);
el("step").onclick = () => {
  pause(true);
  field.step();
};
function startScenario(name = field.preset) {
  field.load(name);
  selected = "A1";
  pause(false);
}
el("reset").onclick = () => startScenario();
Object.assign(window, { field, pause });
for (const name of scenarios) {
  const b = document.createElement("button");
  const preview = new Field(name);
  const scale = name === "Equal lines" || name === "Split line" ? 0.07 : 0.125;
  const circles = preview.units
    .map((u) => {
      const x = 22 + (u.x - width / 2) * scale;
      const y = 18 + (u.y - height / 2) * scale;
      return `<circle cx="${x}" cy="${y}" r="2.8" fill="${colors[u.side]}"/>`;
    })
    .join("");
  const arrows =
    name === "Recovery"
      ? '<path stroke="white" d="M5 18H0M39 18H44M22 10V14M22 22V26"/>'
      : "";
  b.innerHTML = `<svg viewBox="0 0 44 36">${circles}${arrows}</svg>${name}`;
  b.onclick = () => startScenario(name);
  document.querySelector("nav")!.append(b);
}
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
  for (const { id, x, y, side, target } of field.units) {
    if (target) {
      c.strokeStyle = colors[side];
      c.setLineDash([5, 5]);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(target.x, target.y);
      c.stroke();
      c.setLineDash([]);
      arc(target.x, target.y, 5);
      c.stroke();
    }
    if (id === selected) {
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
}
function drawInspector() {
  const u = field.unit(selected);
  const { total, isolation, proximity, surround } = field.exposure(selected);
  const { A, B } = field.influence(u.x, u.y);
  const color = risk(total);
  el("unit").textContent =
    `● ${selected}   ·   ${Math.round(u.x)}, ${Math.round(u.y)}`;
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
function draw() {
  const key = JSON.stringify(field.units) + field.preset;
  if (previous === key + selected) return;
  overlay();
  if (!field.units.some((u) => u.id === selected)) selected = "A1";
  previous = key + selected;
  document
    .querySelectorAll("nav button")
    .forEach((b, i) =>
      b.classList.toggle("active", field.preset === scenarios[i]),
    );
  drawField();
  drawInspector();
}
let drag = false;
function point(e: PointerEvent) {
  const r = canvas.getBoundingClientRect();
  return [
    Math.max(0, Math.min(width, ((e.clientX - r.left) * width) / r.width)),
    Math.max(0, Math.min(height, ((e.clientY - r.top) * height) / r.height)),
  ] as const;
}
canvas.onpointerdown = (e) => {
  const [x, y] = point(e);
  const hit = field.units.find((u) => Math.hypot(x - u.x, y - u.y) < 24);
  if (hit) {
    selected = hit.id;
    drag = true;
    canvas.setPointerCapture(e.pointerId);
  } else field.move(selected, x, y);
};
canvas.onpointermove = (e) => {
  if (drag) field.place(selected, ...point(e));
};
canvas.onlostpointercapture = canvas.onpointerup = () => {
  drag = false;
};
draw();
let last = performance.now(),
  pending = 0;
function frame(now: number) {
  pending += Math.min(100, now - last) * 0.06;
  last = now;
  const n = Math.floor(pending);
  pending -= n;
  if (!paused) field.step(n);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
