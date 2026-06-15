# 🎲 Dungeon Dice Duel

A dice-based hero battle game. Pick a hero, roll the dice, and reduce your
opponent's HP to zero before they do the same to you — against the computer or
against a friend online.

**▶️ Live demo: [dungeon-dice-duel.onrender.com](https://dungeon-dice-duel.onrender.com)**
<!-- 📸 SCREENSHOT: game screen -->
![Game screen](public/assets/readme-assets/game-screen.png)

> ⚠️ The live demo is hosted on Render's free tier, which uses an **ephemeral
> filesystem**. Accounts, stats, and sessions are wiped on every redeploy or
> restart — see [Persistent storage limitation](#-persistent-storage-limitation).

This project started from Scrimba's
[Dungeon Dice Game solo project](https://different-marmoset-f7b.notion.site/Dungeon-Dice-Game-3515ebb3fcab805e837dedb26149ce3a). After completing the challenge, I
extended the game with real-time **multiplayer**, stats page, reconnection, and more (see [What I added](#-what-i-added-on-top-of-the-scrimba-brief)).


---

## 📑 Table of contents

- [How to play](#-how-to-play)
- [The original single-player game](#-the-original-single-player-game)
- [What I added on top](#-what-i-added-on-top)
- [Screenshots](#-screenshots)
- [Tech stack](#-tech-stack)
- [Getting started](#-getting-started)
- [Environment variables](#-environment-variables)
- [Available scripts](#-available-scripts)
- [Project structure](#-project-structure)
- [API overview](#-api-overview)
- [Persistent storage limitation](#-persistent-storage-limitation)
- [Credits](#-credits)

---

## 🕹 How to play

Each hero has three stats: **Attack Power**, **Defense Power**, and **Max HP**.

Every round, the **server** rolls four independent dice:

- An **attack roll** for each side — a random integer from `1` up to that hero's Attack Power.
- A **defense roll** for each side — a random integer from `1` up to that hero's Defense Power.

Damage is then applied to **both** sides in the same round (and can never go below 0):

```
Damage to opponent = your attack roll − opponent's defense roll
Damage to you      = opponent's attack roll − your defense roll
```

When a hero reaches **0 HP**, the battle ends. If both reach 0 in the same round,
it's a **draw**. All dice are rolled authoritatively on the server, so the
outcome can't be tampered with from the browser.

**Single player:** choose your hero and the computer is assigned a random opponent.

**Multiplayer:** create a lobby to get a 6-character invite code, share it with a
friend, and once both players have joined and locked in a hero, the duel begins.
Each round resolves only after **both** players have committed their roll.

---

## 🎯 The original single-player game

The original project is to build a single-player, **server-driven** dice battle game using 
Express as the backend. The flow it defines:

- **Hero roster** — a fixed set of heroes is seeded into SQLite, each with an
  Attack Power, Defense Power, Max HP, and card art, and served to the browser.
- **Pick a hero** — the player chooses one from the roster; the computer is
  automatically assigned a different random hero as the opponent.
- **Battle the computer** — each round the **server** rolls the four dice, applies
  damage to both sides, and returns the updated HP and a round result. The client
  polls/posts over plain **HTTP requests** to play out the duel.
- **Rounds** — the player rolls new dices each round until a hero hits 0 HP.
- **Wins/Losses** — win stats are recorded in a database, but not displayed on the page.
- **Restart** — reset the board and pick again for a rematch against the computer.

This single-player mode is fully preserved in this version — everything below was
layered on top of it.

---

## ✨ What I added on top

The original solo project is a single-player, express-based dice game. All communication were performed with HTTP requests. This version adds complete online play using Web Socket:

### Multiplayer
- **Online duels** between two human players via a shared **invite code**.
- **Real-time sync over WebSockets** — state is pushed to each client as the match
  progresses.
- **Enhanced engine** — added a new set of multiplayer focused methods:
  - **Dice Roll** - the engine only resolves a round after both players have rolled their dice.
  - **Disconnect / reconnect handling** — if a player drops, the opponent is shown a
    disconnected state, and the player can **auto-reconnect** straight back into the
    in-progress match (the server tracks each seat by a stable token).
  <figure style="text-align: center;">
    <img src="public/assets/readme-assets/reconnect.gif" alt="Auto reconnect feature.">
    <figcaption style="font-style: italic; font-size: 0.85em; color: #666; margin-inline: auto;">The game reconnects automatically after dc.</figcaption>
  </figure>

  - **Forfeit** — concede a match; the result is recorded as a win for the opponent.
  - **Rematch / restart request flow** — the server asks for opponent's permission before restarting a match.
  ![Rematch Prompt](public/assets/readme-assets/restart-comfirmation.png)


### Enhanced accounts & sessions
- **Register / log in** with hashed passwords (`bcryptjs`).
- **Guest play** — you can jump into a match without an account, even for multiplayer.
- **SQLite-backed sessions** with secure, `httpOnly`, `sameSite` cookies, rolling
  expiry, and **session-secret rotation** support.
- **Rate limiting** on the auth endpoints.

### Stats & persistence
- Multi-player **win/loss records** ("runs") stored in SQLite and shown on a **Stats page**.
- Login session persists through refresh.
 <figure style="text-align: center;">
    <img src="public/assets/readme-assets/stats-page.png" alt="Stats page.">
    <figcaption style="font-style: italic; font-size: 0.85em; color: #666; margin-inline: auto;">Stats Page.</figcaption>
  </figure>


### Quality-of-life & accessibility
- A **rules/menu panel**, copyable invite codes, and clear lobby/waiting states.
- The game checks for existing active matches upon boot, and rejoins automatically if found.
- Automatic sweeping of **stale/abandoned matches** (30-minute TTL).


---

## 🧰 Tech stack

**Backend**
- [Node.js](https://nodejs.org/) + [Express 5](https://expressjs.com/)
- [TypeScript](https://www.typescriptlang.org/) run directly with [`tsx`](https://github.com/privatenumber/tsx)
- [`ws`](https://github.com/websockets/ws) for WebSocket real-time multiplayer
- [`express-session`](https://github.com/expressjs/session) + [`better-sqlite3-session-store`](https://github.com/timdaub/better-sqlite3-session-store)
- [`bcryptjs`](https://github.com/dcodeIO/bcrypt.js) for password hashing
- [`express-rate-limit`](https://github.com/express-rate-limit/express-rate-limit) for auth throttling
- [`nanoid`](https://github.com/ai/nanoid) for match & invite IDs

**Database**
- [SQLite](https://www.sqlite.org/) via [`better-sqlite3`](https://github.com/WiseLibs/better-sqlite3)

**Frontend**
- Vanilla **HTML / CSS / JavaScript** (ES modules) — no framework
- The initial front-end was provided by Scrimba, and most enhancement were done by coding agents, as this is a backend focused project.  

---

## 🚀 Getting started

### Prerequisites
- Node.js 18+ (a recent LTS recommended)
- npm

### Setup

```bash
# 1. Clone
git clone <your-repo-url>
cd "dungeon dice duel"

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
# then edit .env — at minimum set a strong SESSION_SECRET

# 4. Initialize the database (creates tables + seeds the hero roster)
npm run initdb

# 5. Start the dev server (auto-reloads on changes)
npm run dev
```

The app will be available at **http://localhost:3000**.



---

## 🔌 API overview

REST endpoints (JSON) plus a single WebSocket endpoint for live match updates.

**Auth**
| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create an account (rate-limited). |
| `POST` | `/api/auth/login` | Log in (rate-limited). |
| `POST` | `/api/auth/logout` | Log out. |
| `GET`  | `/api/auth/me` | Returns current logged username. Mints a guest player token if not logged in. |
| `GET`  | `/api/auth/me/stats` | Protected Route. Returns logged-in user's run history. |

**Matches**
| Method | Path | Description |
| --- | --- | --- |
| `GET`  | `/api/match/new?mode=single\|multi` | Create a match; returns `matchId` + `inviteCode`. |
| `POST` | `/api/match/join/:inviteCode` | Join a multiplayer lobby by invite code. |
| `GET`  | `/api/match/active` | Find if the user has a in-progress match based on session data. Returns info about the match if found. |

**Game / battle** (scoped to a match)
| Method | Path | Description |
| --- | --- | --- |
| `GET`  | `/api/matches/:matchId/heroes` | List the selectable heroes. |
| `POST` | `/api/matches/:matchId/battle/start` | Start a single-player battle. |
| `POST` | `/api/matches/:matchId/battle/round` | Commit a roll / resolve a round. |
| `POST` | `/api/matches/:matchId/battle/reset` | Request/accept a rematch. |
| `POST` | `/api/matches/:matchId/battle/forfeit` | Forfeit the match. |
| `POST` | `/api/matches/:matchId/select-hero` | Multiplayer hero selection. |
| `GET`  | `/api/matches/:matchId/state` | Current perspective-aware match state. |

**WebSocket**
| Endpoint | Description |
| --- | --- |
| `GET /ws?matchId=<id>` | Subscribe to live state for a match. Origin-checked and authenticated via the session cookie; only seated participants may subscribe. |

---

## ⚠️ Persistent storage limitation

The live demo is deployed on Render's free tier, whose filesystem is
ephemeral: the container's local disk is reset on every deploy, restart, or
periodic recycle. Because this app stores data in **local SQLite files**
(`database.db` for users/runs, `sessions.db` for sessions), that means:

- **Registered accounts, stats history, and sessions do not survive a redeploy**. After a restart you may need to register again, and prior
  win/loss records are gone.

I am planing on moving to a persistent hosting later. 

---

## 🙏 Credits

- Original concept & solo-project brief: **Scrimba — [Dungeon Dice Game](https://different-marmoset-f7b.notion.site/Dungeon-Dice-Game-3515ebb3fcab805e837dedb26149ce3a)**.
- Multiplayer, real-time sync, reconnection, stats page, and deployment
  built on top of that foundation.
- Hero artwork via [Unsplash](https://unsplash.com/).
- Front-end and this README doc are created with Claude Code.
