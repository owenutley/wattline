# Plan 02 — Daily Puzzle Generator & Weekly Difficulty Curve

**Target Directory:** `src/shared/`, `src/server/core/`  
**Dependencies:** Plan 01 (`src/shared/optics.ts`, `src/shared/solver.ts`)

---

## 1. Objectives

Ensure every day at `00:00 UTC` delivers a fresh, solvable, architecturally themed 7×7 puzzle calibrated to the day of the week—including Sunday's Community Blueprint.

---

## 2. Weekly Difficulty Curve (`src/shared/schedule.ts`)

Map UTC day-of-week (`0 = Sun .. 6 = Sat`) to rule sets:

| Day (UTC) | Mode Name | Allowed Tools | Target Colors | Mechanics | Crystal Count | Target Par Range |
|---|---|---|---|---|---|---|
| **Mon–Tue** | Pure Geometry | Mirror (1W), Splitter (2W) | `WHITE` only | Walls only | 3–4 | 4W–8W |
| **Wed–Thu** | Chromatic | Mirror, Splitter, Prism (3W) | `CYAN`, `MAGENTA`, `YELLOW` (+ optional `WHITE`) | Walls + Prisms | 3–4 | 6W–11W |
| **Fri–Sat** | Stained Glass | Mirror, Splitter, Prism | `RED`, `GREEN`, `BLUE` (mixing required) | Walls + **One-Way Glass** | 3–5 | 8W–14W |
| **Sun** | Community Blueprint | Full toolkit | Any | Highest-upvoted player puzzle of the week (fallback to Stained Glass generator if none) | 3–5 | Verified Par |

---

## 3. Architectural Themes & Naming (`src/shared/themes.ts`)

Every daily puzzle gets a deterministic architectural floorplan name & motif:
- Examples: `"The Botanical Vault"`, `"Observatory Wing B"`, `"Atrium of Mirrors"`, `"The Sunken Conservatory"`, `"East Gallery"`, `"Glassblower's Annex"`, `"Clocktower Loft"`.
- Deterministic selection using `(puzzleNumber % THEMES.length)` with room-specific wall/corridor symmetry hints.

---

## 4. Seeded Puzzle Generator (`src/shared/generator.ts`)

### Solution-First ("Carve & Perturb") Pipeline
1. **Seeded PRNG (`mulberry32`):** Seeded by UTC date string (`YYYY-MM-DD`), ensuring identical output on retries.
2. **Place Emitter:** Perimeter or near-perimeter tile pointing inward.
3. **Construct a Hidden Valid Optical Tree:**
   - Walk rays from the emitter, placing 2–6 virtual tools respecting the day's `allowedTools` and `targetColors`.
   - Place 3–5 Target Crystals along resulting beam paths (preferring mixed-color intersections on Fri–Sat).
   - Place 1–2 One-Way Glass tiles along valid beam paths (`passDir` aligned with ray) on Fri–Sat.
4. **Add Architectural Walls:**
   - Place 6–12 walls on empty tiles *outside* the virtual solution's beam paths to create meaningful routing corridors.
5. **Strip Virtual Tools & Run Optimal Solver (Plan 01):**
   - Clear virtual tools to form the blank playable board.
   - Run `solveOptimal(board)` to confirm solvability and find the true minimum `optimalWatts`.
   - Set `par = optimalWatts + (day >= 3 ? 1 : 0)` (or `optimalWatts` on Mon–Tue) so `"1 Under Par!"` is genuinely achievable by finding the optimal route!
6. **Quality Gate:**
   - Reject trivial boards (`optimalWatts < 3`) or boards with pre-lit crystals at `0W`.
   - Retry up to 50 seeds; fallback to a curated bank of pre-verified boards if needed.

---

## 5. Sunday Community Blueprint Selection (`src/server/core/sunday.ts`)

- Maintain a Redis sorted set `lumen:community:week:<isoWeek>` storing `postId`s of verified Community Challenges published during that week.
- On Sunday `00:00 UTC`:
  1. Fetch candidate `postId`s from the ending week.
  2. Query Reddit post scores (`reddit.getPostById(id)`) to select the highest-upvoted non-deleted Community Challenge.
  3. Snapshot its board, creator username (`u/<author>`), and verified Par into Sunday's daily puzzle (`LUMEN #<num> — "<Level Title>" by u/<author> | Par: <par>W`).
  4. Fall back to the seeded Stained Glass generator if no eligible Community Challenge exists.

---

## 6. Unit Tests (`src/shared/generator.test.ts`)

- Verify 7 consecutive days (Mon–Sun fallback) all generate valid, non-trivial puzzles in `< 200 ms` each.
- Verify Mon–Tue boards never require Prisms or One-Way Glass.
- Verify Wed–Thu boards contain at least one `CYAN | MAGENTA | YELLOW` crystal.
- Verify Fri–Sat boards contain at least one mixed-color (`RED | GREEN | BLUE`) crystal.
