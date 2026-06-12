# Bug TODO

Open issues from the code audit (2026-06-10), ordered roughly by impact.
Items fixed since the audit are listed at the bottom.

## Gameplay correctness

- [*] **Multiplayer stats are never recorded, and the outcome perspective is wrong.**
  `controllers/gameController.ts` (`playRound`): the `updateRun` block uses `result.outcome`,
  which is always computed from **p1's perspective** (`domain/diceGameEngine.ts`,
  `playRound`), and only the session that happened to resolve the round gets an update.
  Fix direction (agreed): attribute results per seat token at terminal outcome using the
  *neutral* outcome (`p1_win` / `p2_win` / `draw`), updating both players' records.
  Keep tokens out of the public `MatchState` — the engine already stores each seat's
  token internally (`SeatState.token`); resolve token → user there or via
  `tokenToPlayerId` in `controllers/matchController.ts`. See notes in chat / below.



  - [ ] Decide run granularity: currently one `runs` row per *session*
        (`createMatch` only creates one when `!session.runId`), reused across matches.
        Per-match rows would mean creating a run per player at join/start instead.
  - [*] Decide how a draw counts — today it records as a loss for the caller. ME: Doesn't record

- [ ] **Single-player endpoints can corrupt a multiplayer match.**
  `engine.startBattle` never checks the mode, so `POST /api/matches/:id/battle/start`
  on a multi match overwrites seat p2 with a computer (`domain/diceGameEngine.ts`).
  Guard with `mode !== 'single' → error`. Related: either player can
  `POST /battle/reset` mid-duel and yank their opponent to the lobby with no
  confirmation — consider requiring the match to be `finished`, or both players' consent.

## Auth / sessions

- [ ] **Guest IDs can collide with real user IDs.**
  `controllers/meController.ts` (`getLoggedUser`): guest id =
  `Number(customAlphabet('0123456789', 10)())` — leading zeros produce small numbers
  that can equal a real autoincrement user id, giving the guest that user's
  `user:<id>` player token (and their stats via `getUserStats`). Give guests a
  distinct token shape instead (e.g. keep them on `sid:<sessionID>` — note the
  `playerToken` doc comment already claims this happens, but it doesn't).

- [ ] **`joinMatch` rejects sessions without a `userId` with a misleading 500.**
  `controllers/matchController.ts`: "Unexpected server error. Please clear browser
  cache." It only works today because the SPA calls `/api/auth/me` first (which mints
  the guest id). Mint the guest session here too (or drop the check), and fix the
  catch block: `res.status(500).json({message: error})` serializes an Error to `{}`.

- [*] **`getUserStats` lets guests through.**
  Guests have a `session.userId`, so they get an empty runs list instead of 401.
  Check `session.isGuest`. Fixed: `requireAuth` middleware on the route; stats page
  now shows a sign-in prompt on 401 instead of a zeroed dashboard.

- [ ] **Session hardening.**
  `server.ts`: hardcoded `'keyboard cat'` secret, missing `saveUninitialized`
  (the deprecation warning in the server logs), default MemoryStore. Fine for dev;
  must change before any deployment.

## Networking / lifecycle

- [ ] **The WS endpoint is unauthenticated.**
  `services/wsManager.ts` (`setupWebSocketServer`): any `matchId` + `token` pair from
  the query string is accepted, and tokens are guessable (`user:<sequential id>`).
  Anyone can watch any match or receive another player's perspective. Validate the
  token against the session (e.g. read the session cookie during the WS upgrade).

- [ ] **Matches and invite codes leak forever.**
  `services/matchManager.ts`: `deleteMatch` is never called; the `matches` and
  `inviteToMatch` maps grow unboundedly. Same for empty client sets in
  `wsManager.matchClients`. Add cleanup on match finish + a TTL sweep.

## Code health

- [ ] **`express.d.ts` references a type that doesn't exist.**
  Declares `engine?: DiceGameEngine` but the import is `Engine`, so `req.engine` is
  effectively untyped; controllers also use `req.engine` without a guard (safe only
  because the `loadMatch` middleware runs first — worth an explicit check or a typed
  helper).

- [ ] **Duplicate hero sources.** `data/heroes.ts` vs `db/heroes.ts` — only the db one
  is used by `matchManager`. Delete the unused one and the stale imports at the top
  of `routes/diceGameRoutes.ts`.

- [ ] **Leftover server `console.log`s.** `services/wsManager.ts` ("broadcasting"),
  `controllers/gameController.ts` (`getAllHeroes` logs every matchId).

- [*] **Combat log `aria-live` spam.** `public/index.html`: the log text mutates every
  24 ms while typing, so screen readers re-announce partial text. Announce the full
  line once (e.g. a visually-hidden mirror node updated on `finishTyping`).
  Fixed: visually-hidden `#combat-log-announcer` live region outside the aria-hidden
  panel; `narrateRound`/`showVerdict` append each full line once.

## Known limitation (not a bug)

- Two tabs in the same browser share a session token, so you can't seat both sides
  of a match locally without an incognito window.

---

## Fixed since the audit

- Join broadcast sent the joiner's perspective to everyone (host seat flip) —
  per-token broadcast in `matchController.joinMatch`.
- `resetBattle` kept stale committed rolls — `resetPlayer` now clears `rolled`/`rolls`.
- Hero-grid clicks ran single-player render logic during multiplayer — unified
  render pipeline (`public/js/render.js`).
- Roll button dead-ended when a multiplayer duel finished / stayed disabled after a
  failed roll — action-button matrix + error re-enable.
- Hardcoded `ws://localhost:3000` and reconnect loop on intentional disconnects —
  `public/js/socket.js`.
- `checkAuth()` failure (`false`) crashed `init()` via destructuring — guarded.
- Dead polling code, mirrored state variables, frontend debug logs — removed in the
  modular refactor.
- Engine errors returned as 500 for start/round — now 404/409.
