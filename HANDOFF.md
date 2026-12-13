# Fieldwork handoff

Canvas 2D RTS with three 5×2 groups per side. Units attack along their own section of the front. Keep the TypeScript simulation deterministic and independent of the UI.

## Start or reconnect

Look for **Fieldwork · Position lab** in Brave at http://localhost:5173/. Reuse the server if running. Otherwise run `npm run dev` here (`npm ci` first if dependencies are missing). Leave Vite running and use its printed URL in Brave.

## Watch and test

In `mcp__cua_repl.js`, first run `let brave = await cua.getApp("Brave Browser")` alone. Then run `await brave.getScreenshot()`. Confirm the active window and use fresh coordinates. When asked to watch, observe only. Test in a separate tab to preserve the user's battle. Reload resets it.

- Box-select with `await brave.drag(from, to)`. Use `await brave.click([x,y], {mouseButton:"right"})` on ground to move or an enemy to attack.
- Check `await brave.getAXState()` for orders and HP. Check screenshots for spacing and front movement.
- Click a flag to select a group. Shift adds groups. F reforms, S stops, Esc deselects.

Reproduce issues with `Field` in `test.ts` (see README.md). Run `npm test` and `npm run build`. Commit each completed change locally. Push only when asked.
