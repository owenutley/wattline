# Plan 03 — React 19 Game UI, Canvas Additive Lighting & Web Audio

**Target Directory:** `src/client/game/`, `src/client/game.tsx`, `src/client/index.css`  
**Dependencies:** Plan 01 (`src/shared/raycast.ts`), Plan 05 (`/api/puzzle`, `/api/solve`, `/api/share`)

---

## 1. Objectives

Deliver the "Blueprint Meets Stained Glass" interactive experience inside `game.html` using **React 19 + Tailwind CSS 4** paired with a crisp **HTML5 `<canvas>` / SVG layered board**—optimized for Reddit Dark Mode, one-thumb mobile & desktop play, instant raycast feedback, post-solve Par optimization, and procedural Web Audio.

---

## 2. Visual Direction ("Blueprint Meets Stained Glass")

- **Palette & Tailwind Theme (`src/client/index.css`):**
  - Background: `#0F172A` (`bg-slate-900` / deep slate-navy, pops in Reddit Dark Mode).
  - Grid Lines: `#1E293B` (1px crisp architectural lines); transitions to warm gold (`#F59E0B` / `#FBBF24`) during the solve illumination wave.
  - Blueprint Coordinates: `A`–`G` across the top and `1`–`7` down the left in `#475569` monospace (`text-[10px]`).
  - Walls: Architectural hatched SVG/CSS blocks (`#1E293B` with `#334155` inner bevel).
  - One-Way Glass: Translucent cyan-tinted pane with directional chevron SVG indicating `passDir`.
  - Target Crystals: Crisp geometric diamond/hexagon SVGs in their required color (`#22D3EE` Cyan, `#E879F9` Magenta, `#FACC15` Yellow, `#EF4444` Red, `#22C55E` Green, `#3B82F6` Blue, `#F8FAFC` White) that ignite with CSS `drop-shadow` glow when lit.
- **Additive-Blended Beam Canvas Overlay (`src/client/game/BeamCanvas.tsx`):**
  - Positioned directly over the 7×7 CSS grid (`pointer-events-none`, HiDPI `devicePixelRatio`-scaled `<canvas>`).
  - Uses `ctx.globalCompositeOperation = 'lighter'` for true additive blending:
    1. Outer soft colored halo (`globalAlpha = 0.35`, `shadowBlur = 14`, `lineWidth = 10`).
    2. Inner bright white core (`globalAlpha = 0.95`, `lineWidth = 2.5`).
  - **Intersection Pulse:** `requestAnimationFrame` loop animates a soft pulsing radial gradient at every `intersections` coordinate in its `mixedColor`.

---

## 3. One-Thumb Controls & Layout (`src/client/game/Board.tsx`)

### Responsive Viewport
- Fits comfortably within mobile portrait Reddit app iFrames without vertical scrolling (`100dvh` flex layout):
  - **Top HUD Bar:** Puzzle title (`#142 — The Botanical Vault`), live **Wattage Meter** (`6W / Par 7W`, emerald if `<= Par`, amber if `> Par`), Crystal progress (`3/4`), Elapsed Timer (`0:48`), Mute toggle, and `[ Play | Studio ]` mode tabs.
  - **Center:** Square `7×7` Blueprint Grid (`aspect-square max-w-[min(92vw,520px)]`) with `A1`–`G7` margin labels.
  - **Compact Bottom Toolbar:**
    - Tool pills filtered to the puzzle's allowed toolkit: `Mirror (1W)` (default), `Splitter (2W)`, `Prism (3W)`, `Erase`.
    - Quick actions: `Undo` | `Clear`.

### Tap Interaction Rules
1. **Tap empty tile:** Places the currently selected tool (no-op if `Erase` is selected).
2. **Tap tile with existing tool:**
   - If `Erase` is selected -> removes the tool.
   - If tapping with the same tool type:
     - `Mirror`: cycles `/` -> `\` -> remove.
     - `Splitter`: removes (since perpendicular split is orientation-agnostic).
     - `Prism`: cycles `CYAN` -> `MAGENTA` -> `YELLOW` -> remove.
   - If a *different* tool is selected in the toolbar -> swaps it directly to the newly selected tool (saves a tap).
3. **Instant Raycasting:** `useMemo(() => raycast(board, placedTools), [board, placedTools])` recalculates synchronously on every tap.

---

## 4. Solve Sequence & Post-Solve Optimization Loop

1. **Instant Solve Trigger:** The moment `raycastResult.solved === true`:
   - Trigger the **Power-On Illumination Wave**: staggered CSS/Canvas animation sweeping outward from the Emitter across the 7×7 grid lines, flashing `#1E293B` -> `#FBBF24` -> `#334155` over `700 ms`.
   - Submit `{ placedTools, elapsedMs }` to `POST /api/solve` in the background.
2. **Non-Blocking Post-Solve Tray:**
   - Slides up cleanly below/over the bottom toolbar without hiding the solved board:
     - Badge: `SOLVED! 6W (1 Under Par!)` or `CLEARED! 9W — Par is 7W`
     - Uniqueness callout: `"Architect: Only 6% of players routed through Row 2"`
     - Actions:
       - **`Heatmap`**: Toggles the Community Heatmap overlay directly on the 7×7 grid (translucent amber/cyan heat tiles + `%` pill per tile).
       - **`Keep Tweaking`**: Minimizes the tray so the player can keep editing to shave off Watts; any new lower-wattage solve automatically updates their record via `POST /api/solve`.
       - **`Share to Comments`**: Calls `POST /api/share` and confirms with `showToast` from `@devvit/web/client`.

---

## 5. Procedural Web Audio Synth (`src/client/lib/audio.ts`)

Zero external audio files—synthesized via Web Audio API (`AudioContext` unlocked on first pointer event, respecting a HUD mute toggle):
- **Mirror/Tool Click:** Short filtered noise burst (`12 ms`) + crisp bandpass click (`1800 Hz -> 900 Hz`) for a tactile mechanical camera-shutter sound.
- **Crystal Lit Chime:** Ascending harmonic chime (`C5, E5, G5, B5, D6`) mapped to the number of lit crystals (`1..5`) using sine + triangle oscillators.
- **Solve Fanfare:** Warm major-9th arpeggio sweep synchronized with the gold blueprint illumination wave.
