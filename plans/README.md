# LUMEN (`wattline`) — Master Implementation Plan

**LUMEN** is a daily 2-minute light-routing and budget optimization puzzle built natively for Reddit using **Devvit Web** (React 19 + Tailwind CSS 4 + Vite frontend, Node.js v22 + Hono + Redis backend, and pure TypeScript shared logic).

> **The Hook:** Every day at `00:00 UTC`, a darkened 7×7 architectural floorplan drops in `r/LumenGame`. Route a beam of light from the Emitter to illuminate every Target Crystal using the cheapest combination of optical tools possible.

---

## Architecture Overview

Aligned with `wattline`'s Devvit Web layout (`package.json`, `devvit.json`, `src/`):

- **`src/shared/`** — Pure TypeScript (zero DOM/Node dependencies) so `npm run test:unit` runs directly via Node's native type-stripping test runner:
  - 7×7 grid types, coordinates (`A1`–`G7`), optical pieces, CMY color-mixing bitmask, loop-safe raycaster, wattage scorer, and bounded optimal solver.
  - Weekly difficulty curve (Mon–Sun), architectural themes, seeded puzzle generator, and date/streak helpers.
  - API request/response contracts in `src/shared/api.ts`.
- **`src/client/`** — React 19 + Tailwind CSS 4 executed inside Reddit's iframe:
  - `splash.html` / `splash.tsx`: Lightweight inline feed card with an HTML5 `<canvas>` 7×7 architectural preview for instant feed rendering.
  - `game.html` / `game.tsx`: Full expanded experience featuring the interactive 7×7 blueprint board (layered HTML5 `<canvas>` additive glow + crisp SVG/DOM hit-targets), compact bottom toolbar, Post-Solve Heatmap overlay, Level Studio tab, and procedural Web Audio synth.
- **`src/server/`** — Node.js v22 Hono serverless backend (`src/server/index.ts`) with `@devvit/web/server` (`redis`, `reddit`, `context`):
  - `routes/api.ts`: Client endpoints (`/api/puzzle`, `/api/solve`, `/api/share`, `/api/studio/publish`).
  - `routes/scheduler.ts`: `00:00 UTC` daily post publisher & pinner + Sunday Community Blueprint selector.
  - `routes/menu.ts`, `routes/forms.ts`, `routes/triggers.ts`: Moderator actions, test puzzle forms, and post deletion cleanup.

---

## Implementation Plan Index

| # | Plan | Scope | Key Deliverables |
|---|---|---|---|
| 01 | [Core Optics Engine & Solver](./01-core-optics-and-solver/README.md) | `src/shared` | 7×7 grid, Mirror/Splitter/Prism/One-Way Glass, CMY-RGB color mixing, loop-safe raycaster, bounded Par solver, unit tests |
| 02 | [Puzzle Generator & Weekly Curve](./02-puzzle-generator-and-weekly-curve/README.md) | `src/shared`, `src/server` | Mon–Sun difficulty rules, architectural themes, seeded generator + quality filters, Sunday Community Blueprint selection |
| 03 | [React Game UI, Canvas Glow & Audio](./03-frontend-react-game-and-audio/README.md) | `src/client/game*` | `#0F172A` blueprint board, Canvas `'lighter'` beam halos, one-thumb controls, post-solve Par tweaking, Web Audio chimes & shutter clicks |
| 04 | [Inline Feed Card (`splash.html`)](./04-inline-feed-card-splash/README.md) | `src/client/splash*` | Lightweight React + `<canvas>` feed preview, title/Par/streak badge, instant launch into `game.html` |
| 05 | [Backend API, Heatmap & Reddit Loop](./05-backend-api-heatmap-and-reddit-loop/README.md) | `src/server`, `devvit.json` | Server-side solution verification, Redis tile heatmap & Uniqueness Score, `00:00 UTC` cron, one-tap comment sharing, auto-flair |
| 06 | [Built-In Level Studio & Community Challenges](./06-level-studio-and-community-challenges/README.md) | `src/client`, `src/server` | Secondary Studio tab, 7×7 editor, live test-play, automatic solvability & Par verification, Community Challenge posting |

---

## Recommended Build Order & Milestones

1. **Milestone 1 — Playable Core (`Plan 01` + `Plan 02`):**
   Build and unit-test the raycaster, color mixing, and solver in `src/shared` first. Verify Mon–Sat puzzle generation produces valid, non-trivial boards with known optimal Par values.
2. **Milestone 2 — Interactive Client (`Plan 03` + `Plan 04`):**
   Build the React 19 + Tailwind 4 blueprint UI, HTML5 Canvas additive lighting layer, and Web Audio synth in `game.tsx`, plus the lightweight `splash.tsx` feed card.
3. **Milestone 3 — Reddit-Native Loop (`Plan 05`):**
   Wire Hono endpoints, Redis persistence, server-side validation, Community Heatmap + Uniqueness Score, `00:00 UTC` daily cron, comment scorecard sharing, and auto-flair.
4. **Milestone 4 — Level Studio & Sunday Loop (`Plan 06`):**
   Add the Level Studio tab, solvability gate, Community Challenge post creation, and Sunday's highest-upvoted Community Blueprint promotion.

---

## Engineering Guardrails (from `AGENTS.md` & `package.json`)

- **TypeScript Style:** Prefer `type` aliases over `interface`, prefer named exports over default exports, never cast types (`as` / `<>`).
- **Devvit Web APIs Only:** Never use `@devvit/public-api` or Blocks. Use `navigateTo`, `showToast`, `showForm`, and `requestExpandedMode` from `@devvit/web/client` instead of `window.location` or `window.alert`.
- **Verification Commands:** Run `npm run test:types`, `npm run lint`, and `npm run test:unit` after each milestone.
