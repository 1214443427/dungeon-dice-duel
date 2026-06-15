// Entry point: wires auth, the landing modal, and the game controls together.
// All game data lives in the store (js/store.js); all DOM output goes through
// the render pipeline (js/render.js), for single player and multiplayer alike.

import { checkAuth, renderGreeting, showHideMenuItems } from './authUI.js';
import { logout } from './logout.js';
import * as api from './js/api.js';
import { game, applyState, onStateChange, resetMatchContext } from './js/store.js';
import { hideMatchClosedModal, render, showStatus, sweepRollButton } from './js/render.js';
import { hideCombatLog } from './js/combatLog.js';
import { connectSocket, disconnectSocket } from './js/socket.js';
import {
  setupLanding,
  openOverlay,
  closeOverlay,
  setInviteStatus,
  showInviteCode,
  reflectAuthState,
} from './js/landing.js';

const primaryActionBtn = document.querySelector('#roll-panel-btn');
const resetBtn = document.querySelector('#reset-btn');
const homeBtn = document.querySelector('#home-btn');
const heroesGrid = document.querySelector('#heroes-grid');
const resetAcceptBtn = document.querySelector('#reset-accept-btn');
const resetDeclineBtn = document.querySelector('#reset-decline-btn');
const forfeitOverlay = document.querySelector('#forfeit-confirm');
const forfeitConfirmBtn = document.querySelector('#forfeit-confirm-btn');
const forfeitCancelBtn = document.querySelector('#forfeit-cancel-btn');
const matchClosedHomeBtn = document.querySelector('#match-closed-home-btn')

const ROLL_SWEEP_MS = 460; // matches the button sweep animation in CSS

let playerToken = null; // identifies this client to the WebSocket
let onBoard = false; // multiplayer: true once we've left the modal for the board

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ===== State subscription =====

let lastPhase = null;

onStateChange((state) => {
  if (game.mode === 'multi' && !onBoard) {
    // Host waits in the invite view until both seats are filled.
    if (!(state.seats.p1.occupied && state.seats.p2.occupied)) {
      setInviteStatus('Waiting for an opponent to join…');
      return;
    }
    onBoard = true;
    closeOverlay();
    hideCombatLog();
  }
  // Back to the lobby (reset accepted, or a fresh match) — drop the old pick and log.
  if (state.phase === 'lobby' && lastPhase !== null && lastPhase !== 'lobby') {
    game.selectedHeroId = null;
    hideCombatLog();
  }
  lastPhase = state.phase;
  if (game.heroes.length === 0 && game.matchId) {
    api.getHeroes(game.matchId)
      .then((heroes) => { game.heroes = heroes; render(); })
      .catch((error) => showStatus(error.message));
  }
  render();
});

// ===== Game flows =====

async function startSinglePlayer() {
  const data = await api.createMatch('single');
  resetMatchContext({ mode: 'single', matchId: data.matchId });
  closeOverlay();
  hideCombatLog();
  game.heroes = await api.getHeroes(game.matchId);
  applyState(await api.fetchState(game.matchId));
}

async function createLobby() {
  const data = await api.createMatch('multi');
  resetMatchContext({ mode: 'multi', matchId: data.matchId });
  onBoard = false;
  showInviteCode(data.inviteCode);
  // Claim my seat, then let the socket deliver every state from here on.
  const joined = await api.joinMatch(data.inviteCode);
  if (joined.seat) game.mySeat = joined.seat;
  connectSocket(game.matchId, playerToken);
}

async function joinLobby(code) {
  const data = await api.joinMatch(code);
  resetMatchContext({ mode: 'multi', matchId: data.matchId });
  if (data.seat) game.mySeat = data.seat;
  // Joining by invite code means both seats are filled — go straight to the board.
  onBoard = true;
  closeOverlay();
  hideCombatLog();
  game.heroes = await api.getHeroes(game.matchId);
  connectSocket(game.matchId, playerToken); // server pushes the current state on connect
}

async function confirmHero() {
  if (!game.selectedHeroId) {
    showStatus('Select a hero before starting battle.');
    return;
  }
  try {
    const state = game.mode === 'multi'
      ? await api.selectHero(game.matchId, game.selectedHeroId)
      : await api.startBattle(game.matchId, game.selectedHeroId);
    applyState(state);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) {
    showStatus(error.message);
  }
}

async function rollRound() {
  // One roll per round: my seat is marked rolled until the round resolves.
  if (game.state?.seats?.[game.mySeat]?.rolled) return;

  primaryActionBtn.disabled = true;
  sweepRollButton();
  try {
    const statePromise = api.playRound(game.matchId);
    const [state] = await Promise.all([statePromise, delay(ROLL_SWEEP_MS)]);
    applyState(state);
  } catch (error) {
    showStatus(error.message);
    primaryActionBtn.disabled = false;
  }
}

// Single player: resets immediately. Multiplayer: registers a restart request —
// the opponent answers through the confirmation dialog, and the resulting state
// (pending request, reset lobby, or declined) arrives via response + broadcast.
async function resetMatch() {
  if (!game.matchId) return;
  try {
    const state = await api.resetBattle(game.matchId, true);
    applyState(state);
  } catch (error) {
    showStatus(error.message);
  }
}

// Responder's answer to the opponent's restart request (dialog buttons).
async function answerResetRequest(accept) {
  if (!game.matchId) return;
  try {
    const state = await api.resetBattle(game.matchId, accept);
    applyState(state);
  } catch (error) {
    showStatus(error.message);
  }
}

// Header home/forfeit button. Outside a live battle it returns to the start
// menu; during one it asks for confirmation, then concedes via the forfeit
// endpoint (the resulting finished state arrives via response + broadcast).
function setForfeitConfirmOpen(open) {
  forfeitOverlay?.classList.toggle('is-open', open);
  forfeitOverlay?.setAttribute('aria-hidden', String(!open));
}

function goHome() {
  if (game.mode === 'multi') disconnectSocket();
  hideCombatLog();
  openOverlay();
}

async function forfeitMatch() {
  // The battle may have ended (e.g. via broadcast) while the dialog was open.
  if (game.state?.phase !== 'in_progress') return;
  try {
    applyState(await api.forfeitMatch(game.matchId));
  } catch (error) {
    showStatus(error.message);
  }
}

async function findActiveMatch(){
  const data = await api.getActiveMatchId()
  if(data && data.activeGameFound && playerToken){
    resetMatchContext({ mode: 'multi', matchId: data.matchId });
    connectSocket(data.matchId, playerToken)
    return data
  }
}

// ===== Game control wiring =====

heroesGrid.addEventListener('click', (e) => {
  const article = e.target.closest('.monster-card');
  if (!article || !heroesGrid.contains(article)) return;

  // Picking is only allowed in the lobby — or after a single-player battle
  // ends, when the grid returns for a rematch with a new hero.
  const phase = game.state?.phase;
  const canPick = phase === 'lobby' || (game.mode === 'single' && phase === 'finished');
  if (!canPick) return;

  const id = Number(article.dataset.heroId);
  const hero = game.heroes.find((h) => h.id === id);
  if (!hero) return;

  game.selectedHeroId = hero.id;
  showStatus('');
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

primaryActionBtn.addEventListener('click', async () => {
  const action = primaryActionBtn.dataset.action;
  if (action === 'start') await confirmHero();
  else if (action === 'roll') await rollRound();
});

homeBtn?.addEventListener('click', () => {
  if (game.state?.phase === 'in_progress') setForfeitConfirmOpen(true);
  else goHome();
});
forfeitCancelBtn?.addEventListener('click', () => setForfeitConfirmOpen(false));
forfeitConfirmBtn?.addEventListener('click', async () => {
  setForfeitConfirmOpen(false);
  await forfeitMatch();
});

resetBtn.addEventListener('click', resetMatch);
resetAcceptBtn?.addEventListener('click', () => answerResetRequest(true));
resetDeclineBtn?.addEventListener('click', () => answerResetRequest(false));
document.getElementById('logout-btn')?.addEventListener('click', logout);

matchClosedHomeBtn?.addEventListener('click', () => {
  hideMatchClosedModal()
  goHome()
})

// ===== Boot =====

setupLanding({
  onSinglePlayer: startSinglePlayer,
  onCreateLobby: createLobby,
  onJoinLobby: joinLobby,
  onLogout: logout,
});

async function init() {
  const auth = await checkAuth(); // returns false when the auth check fails
  const name = auth ? auth.name : false;
  if (auth) playerToken = auth.token;
  renderGreeting(name);
  showHideMenuItems(name);
  reflectAuthState(name);
  const activeMatch = await findActiveMatch()
  if(!activeMatch){
    openOverlay();
  }
  if(activeMatch?.phase === "lobby"){
    // console.log(activeMatch)
    openOverlay();
    showInviteCode(activeMatch.inviteCode)
  }
}

init();
