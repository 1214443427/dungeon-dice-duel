# Bug TODO

Fresh full-app audit (2026-06-14). The previous list (2026-06-10) was stale — most
of its items are now fixed in code (session store + secret rotation, WS auth via the
session cookie + participant check, match TTL sweep in `MatchManager`, per-token
broadcast, `requireAuth` on stats, combat-log live region). Those are listed at the
bottom under "Resolved since last audit".

Findings below are ordered by impact. Items marked **[verified]** were reproduced
against the running server during this audit.

## High impact

- [ ] **`.env` is never loaded — sessions are signed with the insecure dev fallback.** **[verified]**
  Nothing loads `.env`: no `dotenv`, no `--env-file`, no `process.loadEnvFile()`
  (start script is just `npx tsx watch server.ts`). So `SESSION_SECRET`,
  `NODE_ENV`, `APP_ORIGIN`, `DATABASE_PATH` are all undefined at runtime, and
  `middleware/sessionParser.ts` falls back to `["dev-only-insecure-secret"]`.
  Anyone who knows that string can forge session cookies. Fix: load the env file
  (`import 'dotenv/config'` + dependency, or run via `tsx --env-file=.env` /
  `node --env-file`). Also the file uses `KEY = value` with spaces around `=` —
  switch to `KEY=value` to be safe across loaders.

- [ ] **`init()` throws on every page load with no active match.** **[verified]**
  `public/index.js` (`init`, ~L257): `findActiveMatch()` returns `undefined` when
  there is no active match, then `if (activeMatch.phase === "lobby")` dereferences
  `undefined` → `TypeError` (unhandled promise rejection on every normal load).
  The landing overlay still opens (called earlier), so it's latent, but it spams the
  console and will break anything added after it. Fix: `activeMatch?.phase`.

- [ ] **Forfeits never record a win/loss.** **[verified]**
  `controllers/gameController.ts` (`forfeitMatch`) broadcasts the finished state but
  never calls `updateRun`. Forfeiting a single-player match leaves the run at
  `0 battles / 0W / 0L`; in multiplayer neither the forfeiter's loss nor the
  opponent's win is recorded. Fix: on a successful forfeit, resolve the neutral
  outcome (`p1_forfeit`/`p2_forfeit`) to per-seat results and call `updateRun` for
  both `getRunIds()` seats, the same way `playRound` does on a terminal outcome.

- [ ] **`npm run build` fails.** **[verified]**
  `npx tsc --noEmit` errors with TS7016 — no declaration file for
  `better-sqlite3-session-store` (`middleware/sessionParser.ts:2`). The dev server
  works because `tsx` skips type-checking, but the build script is broken. Fix: add a
  `declare module 'better-sqlite3-session-store';` ambient declaration (e.g. in a
  new `*.d.ts`), or install types if they exist.

## Medium impact

- [ ] **Single-player matches reconnect as multiplayer.** **[verified]**
  `GET /api/match/active` (`controllers/matchController.ts`, `findActiveMatch`)
  returns an in-progress single match but no `mode`, and `public/index.js`
  (`findActiveMatch`) hardcodes `resetMatchContext({ mode: 'multi', ... })`. On reload
  a single-player game renders in multiplayer mode (wrong "Opponent" label, the
  restart-request dialog instead of instant reset, forfeit semantics, etc.). Fix:
  return `mode` from the active endpoint and use it on the client; only `connectSocket`
  for multi.

- [ ] **Auth error messages are swallowed in the landing modal.** **[verified]**
  `public/js/landing.js` login/register handlers read `data.error`, but the auth
  controllers return `{ message }` (e.g. `"Username already in use."`,
  `"Invalid credentials"`). Users always see the generic fallback. Fix:
  `data.message || data.error`. (`public/stats.js` already reads both — copy that.)

- [ ] **Empty/abandoned runs inflate stats.** **[verified]**
  `startBattle` and `joinMatch` eagerly insert a `runs` row per new match (keyed by a
  new `matchId`); abandoned or forfeited matches leave the row at 0 battles
  (audit DB: 7 of 20 runs were empty). `public/stats.js` counts every run as a
  "Match" and renders empty history bars. Fix: create the run lazily on the first
  recorded result, or exclude `total_battles = 0` runs from the matches count/history.

## Code health / cleanup

- [ ] **Verbose SQL logging on every request.** `middleware/sessionParser.ts:6` opens
  the session DB with `{ verbose: console.log }`, dumping every SQL statement to the
  server log (visible at startup and on each request). Drop it or gate behind a debug flag.

- [ ] **Stray/dead code.**
  - `services/wsManager.ts:24` — leftover `console.log('on close')`.
  - `services/guestManager.ts` is entirely unused (only commented references in
    `meController.ts`) and is gitignored ("Class practice"), so it isn't in the repo.
    `mintGuestToken` no longer mints an id — it just sets `isGuest`. Remove the dead
    `GuestManager` and the unused `customAlphabet` import in `meController.ts`.
  - `connectSocket(matchId, token)` never uses `token` (the server derives it from the
    session) — drop the param or the values threaded through `index.js`.
  - `clearRuns.js` is a destructive one-off (`DELETE FROM runs`) sitting at repo root —
    move to a `scripts/` dir or document it.

- [ ] **Rate-limit comment is wrong.** `routes/authRoute.ts` says "100 requests" but
  `limit: 10`. Login and register also share one IP-keyed limiter (10 combined
  attempts / 15 min) — confirm that's intended.

- [ ] **DB path is hardcoded in one place.** `db/db.ts` always opens `'database.db'`,
  while `initDatabase.ts` honours `DATABASE_PATH`. Make `db/db.ts` read the same env
  var so the path can be overridden consistently.

- [ ] **Schema hardening (documented, intentional).** `initDatabase.ts` notes it:
  `users.username` has no `UNIQUE` constraint (enforced only in app code), and
  `runs.user_id` has no FK to `users(id)`. Tighten before any real deployment.

## Housekeeping from this audit

- [ ] Remove the test users left in `database.db` by this audit: `check_26819`
  (id 10) and `recon_7017` (id 11) and their `runs` rows. (Deletion was intentionally
  not performed automatically.)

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
