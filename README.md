# TacticalBlocksV2
Another pass with Astra six three

## Fieldwork

Fieldwork is a TypeScript and Canvas 2D prototype for testing how positioning affects unit exposure and the front line.

Run `npm run dev` to open the field (on a clean checkout first run `npm ci` with Node 22.12+).

- Left-click a unit on either side to select it. Drag a box for a group. Shift-click toggles individual units and Shift-drag adds to a selection. Groups stay on one team. A box covering both sides favors the team you started dragging on, then the selected team.
- Right-click open ground to move. Groups keep their spacing. Right-click an opponent to attack. Red brackets mark the target. Units pursue it until within 76 field units and resume pursuit if it moves away. There is no damage.
- Press S to stop selected units. Click empty ground or press Escape to deselect without canceling orders. The inspector tracks the first unit in the selection.

The ring changes at 28, 50 and 70 exposure points. Team color stays inside the ring.

## Driving the field

In the browser console use the live instance with `const f = window.field`. The browser advances it automatically. In TypeScript create a standalone instance with `import { Field } from './sim'` and `const f = new Field()`. Both accept the same commands.

```ts
f.place('A1', 451.5, 300)
f.moveGroup(['B1', 'B2'], 700, 250)
f.attack('A1', 'B1')
f.step(60)
f.stop('A1')
console.log(f.units, f.influence(450, 300), f.exposure('A1'))
```

Coordinates run from (0,0) at top left to (900,600). New A or B prefixed IDs add units. Placement clears any order. Units travel two units per tick at 60 ticks per second and can overlap.

Each circle contributes max(0, 1 − distance/220)². The overlay shows the stronger side. The white front uses the same curve within 105 units of each circle, then smoothly extends its contribution beyond the usual range. This lets the line cross neutral space and can shift it slightly from the exact color boundary. Only the white line uses this extension. Closed loops are shown only when they contain a unit of the team controlling the interior. Fronts reaching the field edge stay visible. Rendering samples every three units. Simulation queries use continuous positions.

Exposure excludes self. Isolation starts at 35 and falls with allied weight. Enemy weight adds up to 30. A weighted sum of enemy direction vectors measures how much their bearings cancel, adding up to 35 for encirclement. All terms update immediately.

Run `npm test` for deterministic checks and `npm run build` for type checking and bundling.
