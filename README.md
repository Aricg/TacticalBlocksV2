# TacticalBlocksV2

## Fieldwork

Fieldwork is a TypeScript and Canvas 2D prototype for testing how positioning affects unit exposure and the front line.

On a clean checkout, run `npm ci` with Node 22.12+ first. From the project directory on macOS, use the following commands.

```sh
./app.sh start   # Start in the background and open the field
./app.sh status  # Show the URL and process ID, or confirm it is stopped
./app.sh stop    # Stop this checkout’s Vite servers
```

Start reuses a running server. A new server uses http://localhost:5173/ and logs to `node_modules/.fieldwork.log`. Set `BROWSER=none` before the start command to skip opening the browser. For foreground development, `npm run dev` still works.

Each army starts with 30 units in three groups of ten. Groups I, II and III deploy five abreast and two ranks deep. Group membership changes when you press F. The rear rank supports the front and steps into vacancies during a line attack.

- Click a numbered flag or double-click a unit to select its surviving group. Shift-click another flag to add its group.
- Left-click a unit on either side to select it. Drag a box for a group. Shift-click toggles individual units and Shift-drag adds to a selection. Groups stay on one team. A box covering both sides favors the team you started dragging on, then the selected team.
- Right-click open ground to move. Groups keep their spacing. Right-click an opponent to order a line attack. Each selected unit faces the closest enemy in its own section. Red brackets show those matchups. Units stop within 30.4 field units and fight. Right-click open ground to withdraw.
- Each order uses the friendly rank’s orientation and the current white front. Sideways limits are halfway to the next ally on each side, capped at 30.4 units. Units switch opponents as enemies cross those limits. A unit with attacking neighbors can advance up to 30.4 units ahead of the leading neighbor. An empty section advances to the front without going past the opposing rank. Issue another attack to redraw the sections.
- Press F to make exactly the selected units into one group around their current center, merging selections across existing groups or splitting off selected members. Unselected units keep their groups and orders. The formation widens with the selection: 10 units form 5 × 2, 20 form 10 × 2, and 30 form 15 × 2. Smaller selections fill up to five front slots before adding a rear rank. Ranks align with the nearest white front, facing enemy territory. The direction is sampled when you press F; without a front, groups use their original facing. Units walk into place and enemies can block them. Flags and double-clicks select the new group.
- Press S to stop selected units. Click empty ground or press Escape to deselect without canceling orders. The inspector tracks the first unit in the selection.

Each unit has 100 HP. Units automatically strike an enemy in range once per second, including while idle or moving. They favor their assigned opponent in range, then the nearest enemy. Only a line attack causes pursuit. A hit costs the defender `round(8 × (1 + exposure / 50))` HP. Both sides strike simultaneously. Defeated units disappear from the field and stop contributing influence. Survivors hold ground or engage the next opponent in their section. Reload the page for a fresh battle.

The ring changes at 28, 50 and 70 exposure points. Team color stays inside the ring.

## Driving the field

In the browser console use the live instance with `const f = window.field`. The browser advances it automatically. In TypeScript create a standalone instance with `import { Field } from './sim'` and `const f = new Field()`. Both accept the same commands.

```ts
const center = f.groupOf('A13')
f.attackGroup(center, 'B13')
f.step(180)
console.log(f.unit('A13').hp, f.hits)
f.moveGroup(center, 319, 300)
f.step(200)
f.reform(center)
console.log(f.units, f.influence(450, 300), f.exposure('A1'))
```

Coordinates run from (0,0) at top left to (900,600). New A or B prefixed IDs add units. Placement clears any order. Units travel up to about 1.26 units per tick at 60 ticks per second. Movement keeps centers at least 17.6 field units apart. Direct test placement bypasses collisions.

Idle allies can sidestep up to 9.6 units to make room. Idle defenders can shift up to 6.4 units toward an incoming route to close a narrow gap. Both try to return when clear. Units in combat hold against friendly traffic. Ground orders blocked by an enemy stay active and resume if the route opens. Right-click elsewhere to withdraw or steer around the obstacle. Collision handling is local and does not search for paths around formations.

Each circle contributes max(0, 1 − distance/88)². The overlay shows the stronger side. The white front uses the same curve within 42 units of each circle, then smoothly extends its contribution beyond the usual range. This lets the line cross neutral space and can shift it slightly from the exact color boundary. Line orders sample this contour at order time. Influence and exposure keep their original falloff. Closed loops are shown only when they contain a unit of the team controlling the interior. Fronts reaching the field edge stay visible. Rendering samples every three units. Simulation queries use continuous positions.

Exposure excludes self. Isolation starts at 35 and falls with allied weight. Enemy weight adds up to 30. A weighted sum of enemy direction vectors measures how much their bearings cancel, adding up to 35 for encirclement. All terms update immediately.

Run `npm test` for deterministic checks and `npm run build` for type checking and bundling.
