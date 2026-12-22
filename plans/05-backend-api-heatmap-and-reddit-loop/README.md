# Plan 05 — Backend API, Redis Heatmap & Reddit-Native Loop

**Target Directory:** `src/server/`, `src/shared/api.ts`, `devvit.json`  
**Dependencies:** Plan 01 (`src/shared/raycast.ts`), Plan 02 (`src/shared/generator.ts`, `src/server/core/sunday.ts`)

---

## 1. Objectives

Power the Reddit-native daily loop on Devvit Web (Node.js v22 + Hono + Redis):
- Automated `00:00 UTC` daily post creation & pinning.
- Authoritative server-side solution verification.
- Real-time Community Heatmap & Uniqueness Score calculation.
- One-tap spoiler-free comment sharing.
- Automatic streak tracking & subreddit user flair updates.

---

## 2. `devvit.json` Configuration

- **Permissions:**
  - `redis: true`
  - `reddit.enable: true`, `scope: "user"`, `asUser: ["SUBMIT_COMMENT"]` (required for posting the scorecard comment as the player).
- **Scheduler (`src/server/routes/scheduler.ts`):**
  - `daily-post`: `"cron": "0 0 * * *"` -> `/internal/scheduler/daily-post` (`00:00 UTC`).
- **Moderator Menu Items (`src/server/routes/menu.ts` & `forms.ts`):**
  - `LUMEN: Post Today's Puzzle` -> `/internal/menu/post-daily` (idempotent manual trigger).
  - `LUMEN: Post Test Puzzle` -> `/internal/menu/post-test` (opens form `/internal/form/test-puzzle` to test Mon–Sun modes).
- **Triggers (`src/server/routes/triggers.ts`):**
  - `onAppInstall`: `/internal/triggers/on-app-install`
  - `onPostDelete`: `/internal/triggers/on-post-delete` (removes deleted Community Challenges from `lumen:community:week:<isoWeek>`).

---

## 3. Redis Data Model

Keyed by `postId` so Daily Posts and Community Challenge posts share one unified solve/heatmap pipeline:

- `lumen:puzzle:<postId>` (JSON): `{ puzzleNumber, dateKey, title, mode, par, optimalWatts, board, isDaily, author? }`
- `lumen:daily:<YYYY-MM-DD>` (string): `postId` of that UTC day's pinned post (cron idempotency guard).
- `lumen:daily:latest` (string): `postId` of the previous pinned daily post (unpinned when the next day's post drops).
- `lumen:solvers:<postId>` (Redis Hash `userId -> JSON`): `{ bestWatts, firstClearMs, toolCounts, placementKeys, solvedAt }`.
- `lumen:heatmap:<postId>` (Redis Hash `tileIndex (0..48) -> count`): Tracks how many solvers placed a tool on each tile (updated atomically when a player's best solution changes).
- `lumen:watts_hist:<postId>` (Redis Hash `watts -> count`): Distribution of best wattage scores for computing `"Top X% Efficiency"`.
- `lumen:user:<userId>:streak` (Redis Hash): `{ currentStreak, maxStreak, lastClearDate, totalSolves, underParCount }`.

---

## 4. Hono API Endpoints (`src/server/routes/api.ts`)

All request/response types live in `src/shared/api.ts`:

1. **`GET /api/puzzle`**
   - Reads `context.postId` and `context.userId`.
   - Returns `{ puzzle, userState: { solved, bestWatts, bestSolution, streak }, solveCount }`.
   - When `userState.solved === true`, also returns `heatmap` & `uniqueness` immediately.

2. **`POST /api/solve`**
   - Body: `{ placedTools: PlacedTool[], elapsedMs: number }`.
   - **Server Verification:** Runs `raycast(puzzle.board, placedTools)` from `src/shared/raycast.ts`. Returns `400` if `!result.solved`.
   - **Persistence:**
     - First solve for `(postId, userId)`: writes `lumen:solvers:<postId>`, increments `lumen:heatmap:<postId>` for each placed tool tile, increments `lumen:watts_hist:<postId>`, and updates `lumen:user:<userId>:streak` (if `puzzle.isDaily`).
     - Repeat solve with `result.wattage < existing.bestWatts`: updates `bestWatts`, adjusts `lumen:watts_hist`, and swaps tile counts in `lumen:heatmap`.
   - **Auto-Flair Update (on Daily first solve):**
     - Computes flair text based on streak & efficiency, e.g. `🔥 12 | 💡 Master Optician` (tiers: `Apprentice`, `Optician`, `Master Optician`, `Prism Architect`), and calls `reddit.setUserFlair(...)` inside a `try/catch` so missing permissions never fail the solve response.
   - **Uniqueness & Efficiency Calculation:**
     - **Efficiency Percentile:** Percentage of solvers with `watts >= userBestWatts` (e.g., `"Top 8% Efficiency"`).
     - **Uniqueness Score:** Compares the user's placed tiles against `lumen:heatmap:<postId>` to highlight the rarest tile or row/column used (e.g., `"Architect: Only 6% of players routed through Row 2"`).
   - Returns `{ isNewBest, bestWatts, parDelta, heatmap, efficiencyPct, uniquenessCallout, streak }`.

3. **`POST /api/share`**
   - Requires authenticated `userId` and a verified solve in `lumen:solvers:<postId>`.
   - Formats the spoiler-free scorecard:
     ```
     LUMEN #142 ⚡ 6W (1 Under Par!)
     🪞×4  🔀×1  🔺×0 | ⏱️ 0:48 | 🌟 Top 8% Efficiency
     ```
   - Calls `reddit.submitComment({ id: postId, text, runAs: 'USER' })` and guards against duplicate share spam per post/user.

---

## 5. Daily Cron Flow (`/internal/scheduler/daily-post`)

1. Compute today's UTC date (`YYYY-MM-DD`) and sequential `puzzleNumber`.
2. Check `redis.get('lumen:daily:' + dateKey)`—exit early if already posted.
3. If Sunday (`day === 0`), run `selectSundayBlueprint()` (Plan 02); otherwise run `generateDailyPuzzle(dateKey)`.
4. Unpin `lumen:daily:latest` if set.
5. Call `reddit.submitCustomPost(...)` with title `LUMEN #${num} — "${title}" | Par: ${par}W`, then sticky/pin it.
6. Persist `lumen:puzzle:<postId>`, `lumen:daily:<dateKey>`, and `lumen:daily:latest`.
