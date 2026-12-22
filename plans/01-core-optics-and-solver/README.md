# Plan 01 — Core Optics Engine, Color Mixing & Bounded Solver

**Target Directory:** `src/shared/`  
**Dependencies:** None (pure TypeScript, zero DOM/Node runtime dependencies)

---

## 1. Objectives

Implement the deterministic 7×7 optical simulation, color-mixing model, wattage scorer, and bounded optimal solver that power:
1. Real-time client raycasting on every tap (`< 1 ms`).
2. Authoritative server-side solution verification (anti-cheat).
3. Automatic solvability & Par computation for Daily Puzzles and Level Studio submissions.

---

## 2. Grid & Coordinate Specification

- **Dimensions:** `7 × 7` (`GRID_SIZE = 7`).
- **Coordinate System:**
  - Columns: `0..6` mapped to `A..G` (`A1` is top-left `(0, 0)`, `G7` is bottom-right `(6, 6)`).
  - Helper functions: `toCoord(x, y) -> "B3"` and `fromCoord("B3") -> { x: 1, y: 2 }`.
- **Cardinal Directions:** `N = 0`, `E = 1`, `S = 2`, `W = 3` with delta vectors `[(0,-1), (1,0), (0,1), (-1,0)]`.

---

## 3. Data Model (`src/shared/optics.ts`)

### Fixed Board Tiles (`BoardTile`)
- `empty`: Traversable by light, allows player tool placement.
- `wall`: Blocks all light from all directions; non-placeable.
- `one_way_glass`: Lets light pass **only** when traveling in `passDir` (`N | E | S | W`) and blocks beams entering from any other direction. Non-placeable.
- `emitter`: Fixed position + `emitDir`, emits a continuous `WHITE` beam. Non-placeable.
- `crystal`: Fixed position + `targetColor` (`WHITE | CYAN | MAGENTA | YELLOW | RED | GREEN | BLUE`). Non-placeable. Transparent like stained glass (illuminates on incoming beams and allows light to continue straight through), enabling clever multi-crystal routing and low-wattage optimizations.

### Player-Placed Optical Tools (`PlacedTool`)
Every placed piece adds to Wattage Cost:
1. **`mirror` (1 Watt):**
   - Variants: `SLASH` (`/`) and `BACKSLASH` (`\`).
   - Reflection table:
     - `/` (`SLASH`): `N <-> E`, `S <-> W`.
     - `\` (`BACKSLASH`): `N <-> W`, `S <-> E`.
2. **`splitter` (2 Watts):**
   - Splits one incoming beam into **two perpendicular beams** (left & right relative to travel direction).
   - Orientation-agnostic perpendicular split keeps one-thumb placement fast (1 tap to place, 1 tap to remove/replace).
3. **`prism` (3 Watts):**
   - Tints a `WHITE` beam into `CYAN`, `MAGENTA`, or `YELLOW`.
   - Has 3 tint states (`CYAN`, `MAGENTA`, `YELLOW`) that players cycle through by tapping the placed prism.
   - Already-colored beams pass through unchanged so players do not accidentally overwrite a mixed/tinted beam.

---

## 4. Color Mixing Model (`src/shared/colors.ts`)

Use a 4-bit mask (`CMY` + `WHITE`) so mixing is associative, commutative, and O(1):
- `NONE = 0` (`0000`)
- `CYAN = 1` (`0001`)
- `MAGENTA = 2` (`0010`)
- `YELLOW = 4` (`0100`)
- `WHITE = 8` (`1000`)
- **Derived Mixes (for Crystals & Intersections):**
  - `CYAN | YELLOW = 5` -> **`GREEN`**
  - `CYAN | MAGENTA = 3` -> **`BLUE`**
  - `MAGENTA | YELLOW = 6` -> **`RED`**
  - `CYAN | MAGENTA | YELLOW = 7` -> **`OVERMIX`** (does not match `R/G/B/C/M/Y/W`, forcing exact pairing)
- **Crossing vs. Crystal Mixing:**
  - When two beams cross on an empty tile, **each beam continues along its own path with its original color**, while the tile's `mixGlow` records their combined color for the pulsing intersection visual.
  - When multiple beams hit a `crystal` tile, the crystal's `receivedMask` accumulates the bitwise OR of incoming CMY bits (or `WHITE` if untinted). A crystal is **lit** if `receivedMask === crystal.targetColor`.

---

## 5. Loop-Safe Raycaster (`src/shared/raycast.ts`)

- **Algorithm:** Iterative BFS/queue of beam rays `{ x, y, dir, color }`.
- **Cycle Prevention:** Maintain a `Set<number>` (or packed `Uint8Array`) of visited `(x, y, dir, color)` states. If a ray enters an already-visited state, terminate that branch immediately.
- **Outputs (`RaycastResult`):**
  - `segments`: Array of `{ x1, y1, x2, y2, dir, color }` for Canvas rendering.
  - `intersections`: Array of `{ x, y, mixedColor }` where ≥2 distinct beam colors cross.
  - `crystalStates`: Array of `{ x, y, targetColor, receivedColor, isLit }`.
  - `solved`: `boolean` (`true` iff every crystal has `isLit === true`).
  - `wattage`: Total watts (`1 * mirrors + 2 * splitters + 3 * prisms`).
  - `toolCounts`: `{ mirror, splitter, prism }`.

---

## 6. Bounded Optimal Solver (`src/shared/solver.ts`)

Needed for Daily Par calculation and Level Studio verification:
- **Search Strategy:** Iterative Deepening Branch-and-Bound by **Wattage budget** (`budget = 1 .. MAX_PAR`, e.g., `16W`):
  - Only consider placing tools on empty tiles currently reached by *at least one* beam (pruning unreachable tiles dramatically shrinks the 49-tile search space).
  - Branch on placing `mirror` (`1W`), `splitter` (`2W`), or `prism` (`3W`, only if `allowedTools` includes prism and an unlit crystal needs color).
  - Cap node expansions (`MAX_NODES = 150_000` or `500 ms` budget) so pathological custom levels fail gracefully without timing out serverless routes.
- **Outputs:**
  - `solvable: boolean | 'timeout'`
  - `optimalWatts?: number`
  - `sampleSolution?: PlacedTool[]`

---

## 7. Unit Tests (`src/shared/optics.test.ts`)

- Mirror `/` and `\` reflections for all 4 cardinal directions.
- Infinite mirror loop termination (e.g., 4-mirror rectangle) without hanging.
- Splitter perpendicular branching & wattage counting.
- Prism tinting (`WHITE` -> `C/M/Y`) and colored pass-through.
- Color mixing: `C+Y=G`, `C+M=B`, `M+Y=R`, crossing preservation, crystal exact-match validation.
- One-Way Glass directional pass/block behavior.
- Solver finds exact known optimal Par on curated 7×7 test boards.
