# Plan 06 — Built-In Level Studio & Community Challenges

**Target Directory:** `src/client/game/Studio.tsx`, `src/server/routes/api.ts`, `src/shared/studio.ts`  
**Dependencies:** Plan 01 (`src/shared/solver.ts`), Plan 03 (`src/client/game/Board.tsx`), Plan 05 (`src/server/routes/api.ts`)

---

## 1. Objectives

Enable players to design, test-play, verify, and publish their own 7×7 puzzles directly from a secondary **`Studio`** tab inside `game.tsx`—feeding the weekly **Community Challenge** stream and Sunday's **Community Blueprint** daily post.

---

## 2. Studio Tab UI & Workflow (`src/client/game/Studio.tsx`)

Switching to the `[ Studio ]` tab in the top HUD transitions the 7×7 board into **Authoring Mode**:
- **Authoring Palette (Bottom Toolbar):**
  - `Wall` (solid architectural block)
  - `One-Way Glass` (tap placed pane to rotate `passDir`: `N -> E -> S -> W`)
  - `Emitter` (exactly 1 required; placing moves the existing emitter; tap to rotate `N -> E -> S -> W`)
  - `Crystal` (3 to 5 required; tap to cycle color `WHITE -> CYAN -> MAGENTA -> YELLOW -> RED -> GREEN -> BLUE`)
  - `Erase` (clears tile)
- **Live Validation Checklist (HUD):**
  - `[✓] 1 Emitter placed`
  - `[✓] 3–5 Crystals placed`
  - `[✓] Solvable & Verified (Par: 8W)`
- **Two-Step "Test & Publish" Flow:**
  1. **`Test Play` Toggle:** Switches the Studio board into **Play Mode** using the player's optical toolkit (`Mirror`, `Splitter`, `Prism`) so the author can test-solve their creation with live raycasting.
  2. **`Verify & Publish` Button:**
     - Prompts for a Level Title (3–40 chars) via a clean React modal or `showForm` from `@devvit/web/client`.
     - Sends `{ title, board, authorSolution? }` to `POST /api/studio/publish`.

---

## 3. Server-Side Verification & Publishing (`POST /api/studio/publish`)

Never trust client solvability claims—always verify on the server:
1. **Structural Validation (`src/shared/studio.ts`):**
   - Exactly 1 `emitter`.
   - Between `3` and `5` `crystal`s.
   - Clean 7×7 grid with no overlapping fixed elements.
2. **Solvability & Par Computation:**
   - Run `solveOptimal(board)` (Plan 01, bounded to `500 ms` / `150_000` nodes).
   - Reject `400` if unsolvable, trivial (`optimalWatts < 3`), or any crystal is already lit with `0` tools placed.
   - If the solver times out on a complex board, accept *only* if the author's `authorSolution` passes `raycast(board, authorSolution).solved === true`, setting `par = authorSolutionWattage`.
3. **Rate Limiting & Anti-Spam:**
   - Cap each user at e.g. `2` published Community Challenges per UTC day via Redis key `lumen:studio:ratelimit:<userId>:<YYYY-MM-DD>`.
4. **Create Playable Reddit Post:**
   - Call `reddit.submitCustomPost` with title:
     `[Community Blueprint] "${title}" by u/${username} | Par: ${par}W`
   - Store `lumen:puzzle:<newPostId>` with `{ isDaily: false, isCommunity: true, author: username, par, optimalWatts, board }`.
   - Add `newPostId` to `lumen:community:week:<isoWeek>` so Sunday's scheduler can select the highest-upvoted Community Challenge of the week!
5. **Client Redirect:**
   - Return `{ postUrl }` to the client and offer a `"View Post"` action calling `navigateTo(postUrl)` from `@devvit/web/client`.
