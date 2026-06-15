# Bug TODO

Fresh full-app audit (2026-06-14). The previous list (2026-06-10) was stale — most
of its items are now fixed in code (session store + secret rotation, WS auth via the
session cookie + participant check, match TTL sweep in `MatchManager`, per-token
broadcast, `requireAuth` on stats, combat-log live region). Those are listed at the
bottom under "Resolved since last audit".

Findings below are ordered by impact. Items marked **[verified]** were reproduced
against the running server during this audit.

## High impact

- [x] **`.env` is never loaded — sessions are signed with the insecure dev fallback.**
  FIXED (2026-06-14): `import 'dotenv/config'` added as the first line of `server.ts`
  (must precede `sessionParser`/`wsManager`, which read `process.env` at module load).
  Verified the real `SESSION_SECRET` is now loaded. The `KEY = value` spacing in `.env`
  parses fine under dotenv, so it was left as-is.

- [x] **`init()` throws on every page load with no active match.**
  FIXED: `public/index.js` now uses `activeMatch?.phase`.

- [x] **Forfeits never record a win/loss.**
  FIXED: `controllers/gameController.ts` (`forfeitMatch`) now calls `updateRun` for both
  `getRunIds()` seats. Note: the original fix recorded the winner as a *loss* too — the
  p2 branch compared `result === 'p2_forfeit'` (copy-paste); corrected to
  `result === 'p1_forfeit'`. Verified: forfeiter 0W/1L, opponent 1W/0L.

- [x] **`npm run build` fails.**
  FIXED (2026-06-14): added a typed ambient declaration in
  `better-sqlite3-session-store.d.ts` (and un-ignored it in `.gitignore`, alongside
  `express.d.ts`). `tsc` now exits 0.

## Medium impact

- [x] **Single-player matches reconnect as multiplayer.**
  FIXED: `controllers/matchController.ts` (`findActiveMatch`) now returns
  `activeGameFound: false` when `engine.getMode() !== "multi"`, so single-player matches
  are no longer auto-reconnected and the client's hardcoded `mode:'multi'` never applies
  to them. Verified an in-progress single match returns not-found.

- [x] **Auth error messages are swallowed in the landing modal.**
  FIXED: `public/js/landing.js` now reads `data.message` in both the login handler and
  the register handler (the register one initially still read `data.error` — corrected
  2026-06-14), so server messages like `"Username already in use."` /
  `"Invalid credentials"` now surface.

- [x] **Empty/abandoned runs inflate stats.**
  FIXED (chosen approach: filter, don't delete): `db/runs.ts` (`getRunsByUserId`) now
  selects `... AND total_battles > 0`, so abandoned/drawn runs (0 battles, nothing
  recorded) are excluded from the matches count and history. A note on `public/stats.html`
  explains that only win/loss matches are recorded. Rows still accumulate in the DB, but
  that's acceptable for this app's scale.

## Code health / cleanup

- [x] **Verbose SQL logging on every request.** FIXED: `middleware/sessionParser.ts`
  opens the session DB without `{ verbose: console.log }`.

- [x] **Leftover `console.log('on close')`** in `services/wsManager.ts` — commented out.

- [x] **Rate-limit comment is wrong.** FIXED: `routes/authRoute.ts` comment now matches
  `limit: 10`. (Login and register still share one IP-keyed limiter — 10 combined
  attempts / 15 min; left as-is, presumed intended.)

- [x] **DB path is hardcoded.** FIXED: `db/db.ts` now reads
  `process.env.DATABASE_PATH ?? 'database.db'`, consistent with `initDatabase.ts`.

- [ ] **Remaining dead code (minor).**
  - `services/guestManager.ts` is entirely unused (only commented references in
    `meController.ts`) and is gitignored ("Class practice"). `mintGuestToken` no longer
    mints an id — it just sets `isGuest`. Remove the dead `GuestManager` and the unused
    `customAlphabet` import in `meController.ts`.
  - `connectSocket(matchId, token)` never uses `token` (the server derives it from the
    session) — drop the param or the values threaded through `index.js`.
  - `clearRuns.js` is a destructive one-off (`DELETE FROM runs`) sitting at repo root —
    move to a `scripts/` dir or document it.

- [~] **Schema hardening.** `initDatabase.ts` now declares `users.username` `UNIQUE`
  and `runs.user_id REFERENCES users(id)` (initial edit had invalid SQLite syntax —
  `UNIQUE`/`FOREIGN KEY` clauses were malformed and crashed init; corrected 2026-06-14).
  Caveats: `CREATE TABLE IF NOT EXISTS` only applies to a fresh DB, so the existing
  `database.db` keeps the old schema until migrated/recreated; and the FK isn't enforced
  unless the connection sets `PRAGMA foreign_keys = ON` (off by default).

## Housekeeping from this audit

- [ ] Remove the test users left in `database.db` by API testing (and their `runs` rows):
  `check_26819` (10), `recon_7017` (11), `sess_6419` (13), `ffa_14610` (14),
  `ffb_2568` (15), `logintest_21831` (16), `fix_a_14317` (17), `fix_b_28261` (18).
  Deletion was intentionally not performed automatically.

## Known limitation (not a bug)

- Two tabs in the same browser share a session token, so you can't seat both sides of
  a match locally without an incognito window.

---

## Verified working during this audit

- Single-player: create → heroes → start → rounds → finish; win recorded to `runs`
  for a logged-in user.
- Multiplayer: create lobby → both seats join by invite → both select heroes →
  commit/resolve round flow (one roll per seat, idempotent double-submit, resolves
  only when both have rolled) → forfeit ends the match.
- Auth: register, duplicate-register rejection, bad-login rejection, guest token
  minting via `/api/auth/me`, `requireAuth` gating `/stats`.

## Resolved since the previous (2026-06-10) audit

- **Login never persisted the session (sessions "thrown out").** `loginUser`
  (`controllers/authController.ts`) captured `const session = req.session` before
  `await regenerate(req)`, which swaps in a fresh session object; it then wrote
  `userId` to the stale, discarded session. The new cookie's session got `isGuest:false`
  but no `userId`, so `/api/auth/me` reported logged-out. Register was unaffected
  (it used `req.session` directly). FIXED (2026-06-14): write `req.session.userId`
  after `regenerate`. Verified login now persists.
- Session hardening: SQLite-backed session store, `SESSION_SECRET`/`_OLD` rotation,
  `httpOnly`/`sameSite`/`secure`-in-prod cookie, renamed cookie, rolling expiry
  (note: secret only takes effect once `.env` is actually loaded — see High impact).
- WS endpoint authenticated: origin allow-list + `sessionParser` on upgrade +
  participant check (`getState(token).youAre`) before subscribing.
- Match lifecycle: `MatchManager` TTL sweep + `deleteMatch` closing WS clients.
- Single-player mode guard added (`startBattle` returns `NOT_SINGLE_PLAYER`).
- Multiplayer stats recorded per seat via `getRunIds()` + neutral outcome in `playRound`.
- Single-player rematch reuses the run instead of creating a new one each time.
- `requireAuth` middleware gates `/api/auth/me/stats`; stats page shows a sign-in prompt.
- Combat-log `aria-live` spam fixed via the `#combat-log-announcer` mirror node.
