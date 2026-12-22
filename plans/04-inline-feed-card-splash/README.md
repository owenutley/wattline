# Plan 04 — Inline Feed Card (`splash.html` / `splash.tsx`)

**Target Directory:** `src/client/splash.html`, `src/client/splash.tsx`, `src/client/lib/previewCanvas.ts`  
**Dependencies:** Plan 01 (`src/shared/optics.ts`), Plan 05 (`GET /api/puzzle`)

---

## 1. Objectives

Provide an ultra-fast, lightweight inline feed card rendered directly in the `r/LumenGame` Reddit feed (`splash.html` entrypoint in `devvit.json`). Per `AGENTS.md`, `splash.tsx` must stay slim and keep heavy editor/audio/studio dependencies strictly inside `game.html`.

---

## 2. Visual & Layout Design

- **Dark Mode Blueprint Card (`#0F172A` with `#1E293B` border):**
  - **Header Row:** `LUMEN #142` pill + Day/Mode badge (`Chromatic • Wed`) + `Par: 7W` indicator.
  - **Title:** `"The Botanical Vault"` (or Community Blueprint title + `by u/author` on Sundays / Community Challenges).
  - **Centerpiece — `<canvas>` 7×7 Architectural Preview (`previewCanvas.ts`):**
    - Draws the `#1E293B` blueprint grid, walls, one-way glass, emitter (with an initial white beam stub), and unlit colored target crystals.
    - If the current user has already solved this post (returned by `GET /api/puzzle`), renders their **solved beam path** in glowing stained-glass colors alongside a compact `CLEARED • 6W (1 Under Par)` pill and streak badge (`🔥 12`).
  - **Footer CTA:**
    - Primary button: `"Illuminate"` / `"Play Today's Puzzle"` (or `"Optimize (6W)"` if already solved) calling `requestExpandedMode(event, 'game')` from `@devvit/web/client`.

---

## 3. Performance & Bundle Hygiene

- Ensure `splash.tsx` imports **only** lightweight shared types/constants + `previewCanvas.ts` (never Level Studio, solver, or Web Audio synth modules).
- Draw an immediate skeleton 7×7 `#1E293B` grid on mount so there is zero layout shift before `GET /api/puzzle` resolves.
