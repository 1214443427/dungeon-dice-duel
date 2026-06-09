import { checkAuth, renderGreeting, showHideMenuItems } from './authUI.js';
import { logout } from './logout.js';

document.getElementById('logout-btn').addEventListener('click', logout) 

const primaryActionBtn = document.querySelector('#roll-panel-btn');
const resetBtn = document.querySelector('#reset-btn');
const heroesGrid = document.querySelector('#heroes-grid');
const statusMessage = document.querySelector('#status-message');
const nextStepMessage = document.querySelector('#next-step-message');
const goalLabel = document.querySelector('#goal-label');
const goalText = document.querySelector('#goal-text');
const heroTemplate = document.querySelector('#hero-template');
const playerSlot = document.querySelector('#player-slot');
const computerSlot = document.querySelector('#computer-slot');
const statusPanel = document.querySelector('#status-panel');
const headerChooseMessage = document.querySelector('#header-choose-message');
const landingOverlay = document.querySelector('#landing-overlay');
const landingGreeting = document.querySelector('#landing-greeting');
const landingViews = document.querySelectorAll('.landing-view');
const landingAccountGuest = document.querySelector('#landing-account-guest');
const landingAccountUser = document.querySelector('#landing-account-user');
const landingLogoutBtn = document.querySelector('#landing-logout-btn');
const createMatchBtn = document.querySelector('#create-match-btn');
const joinMatchBtn = document.querySelector('#join-match-btn');
const createMatchStatus = document.querySelector('#create-match-status');
const joinForm = document.querySelector('#join-form');
const inviteCodeInput = document.querySelector('#invite-code');
const joinStatus = document.querySelector('#join-status');
const modalLoginForm = document.querySelector('#modal-login-form');
const modalLoginStatus = document.querySelector('#modal-login-status');
const modalRegisterForm = document.querySelector('#modal-register-form');
const modalRegisterStatus = document.querySelector('#modal-register-status');
const modeSingleBtn = document.querySelector('#mode-single-btn');
const modeMultiBtn = document.querySelector('#mode-multi-btn');
const inviteCodeDisplay = document.querySelector('#invite-code-display');
const inviteStatus = document.querySelector('#invite-status');
const copyInviteBtn = document.querySelector('#copy-invite-btn');

let matchId = null;
let heroes = [];
let selectedHeroId = null;
let playerHero = null;
let computerHero = null;
let playerHp = 0;
let computerHp = 0;
/** @type {{ playerAttack: number, playerDefense: number, computerAttack: number, computerDefense: number } | null} */
let lastRoundRolls = null;
const ROLL_SWEEP_MS = 460;

// 'single' = vs computer (legacy flow); 'multi' = two humans synced via polling.
let gameMode = 'single';
/** @type {'p1' | 'p2' | null} */
let mySeat = null;
/** @type {number | null} */
let pollTimer = null;
let inMultiGame = false; // true once the multiplayer board (not the modal) is showing
// Last MatchState received from polling (see engine getState()).
let lastMultiState = null;
// Snapshot of the last rendered multiplayer view, used to drive animations on change only.
let prevRender = null;
// My own committed roll for the current (not yet resolved) round, from the /battle/round response.
let myPendingRoll = null;
const POLL_MS = 1500;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function showStatusError(error) {
  statusMessage.textContent = error.message;
}

// ===== Combat animations (shared by single + multiplayer) =====

function restartAnimation(el, className, clearAfterMs) {
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth; // force reflow so the animation can replay
  el.classList.add(className);
  if (clearAfterMs) setTimeout(() => el.classList.remove(className), clearAfterMs);
}

function animateRoll(slotEl) {
  restartAnimation(slotEl?.querySelector('.battle-card'), 'is-rolling-dice', 600);
}

function animateDamage(slotEl, amount) {
  if (!slotEl || !(amount > 0)) return;
  restartAnimation(slotEl.querySelector('.battle-card'), 'is-hit', 600);
  const float = document.createElement('span');
  float.className = 'damage-float';
  float.textContent = `-${amount}`;
  slotEl.appendChild(float);
  setTimeout(() => float.remove(), 1100);
}

// kind: 'win' | 'lose' | 'draw'
function showResultBanner(text, kind) {
  let banner = document.getElementById('result-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'result-banner';
    document.body.appendChild(banner);
  }
  banner.className = `result-banner result-banner--${kind}`;
  banner.textContent = text;
  restartAnimation(banner, 'is-show', 2600);
}

async function readJson(response, fallbackMessage) {
  const bodyText = await response.text();
  let data;

  try {
    data = bodyText ? JSON.parse(bodyText) : {};
  } catch {
    throw new Error(`${fallbackMessage} (HTTP ${response.status})`);
  }

  if (!response.ok) {
    throw new Error(data.message || `${fallbackMessage} (HTTP ${response.status})`);
  }

  return data;
}

function getSelectedHero() {
  return heroes.find((h) => h.id === selectedHeroId) || null;
}

function battleHpBlockHtml(hpToShow, maxHp, hpRatio) {
  const alive = Number(hpToShow) > 0;
  let extraClass = '';
  if (alive && hpRatio < 0.15) extraClass = ' battle-hp--critical';
  else if (alive && hpRatio < 0.35) extraClass = ' battle-hp--low';

  return `
    <div class="battle-hp${extraClass}" style="--hp-ratio: ${hpRatio}" role="group" aria-label="Hit points">
      <div class="battle-hp-bar" aria-hidden="true"><span class="battle-hp-bar-fill"></span></div>
      <div class="battle-hp-values">
        <span class="battle-hp-label">HP</span>
        <span class="battle-hp-current">${hpToShow ?? '-'}</span><span class="battle-hp-max-den"> / ${maxHp ?? '-'}</span>
      </div>
    </div>
  `;
}

function updateNextStepMessage() {
  const battleInProgress = Boolean(playerHero && computerHero);
  const battleEnded =
    battleInProgress && (Number(playerHp) <= 0 || Number(computerHp) <= 0);
  goalLabel.textContent = 'Goal';
  goalText.textContent = 'Reduce opponent HP to 0 before yours reaches 0.';

  if (!selectedHeroId) {
    nextStepMessage.textContent = '';
    return;
  }

  if (!computerHero) {
    nextStepMessage.textContent = 'Click Start Battle to summon an opponent.';
    return;
  }

  if (battleEnded) {
    nextStepMessage.textContent = 'Battle over.';
    goalLabel.textContent = 'Click New opponent or select a new hero';
    goalText.textContent = '';
    return;
  }

  nextStepMessage.textContent = '';
}

function getPrimaryActionState() {
  const battleInProgress = Boolean(playerHero && computerHero);
  const battleEnded =
    battleInProgress && (Number(playerHp) <= 0 || Number(computerHp) <= 0);

  if (!selectedHeroId) {
    return { label: 'Start Battle', disabled: true, action: 'start' };
  }

  if (!computerHero || battleEnded) {
    return { label: battleEnded ? 'New opponent' : 'Start Battle', disabled: false, action: 'start' };
  }

  return { label: 'Roll Next Round', disabled: false, action: 'roll' };
}

function syncStatusPanelVisibility() {
  if (!statusPanel) return;
  const showStatusPanel = Boolean(selectedHeroId);
  statusPanel.classList.toggle('status-panel--collapsed', !showStatusPanel);
  if (headerChooseMessage) {
    headerChooseMessage.classList.toggle('is-hidden', showStatusPanel);
  }
}

function renderBattleCard(containerEl, hero, emptyText, currentHp, rollMode) {
  if (!containerEl) return;

  const cardEl = containerEl.querySelector('.battle-card');
  if (!cardEl) return;

  if (!hero) {
    cardEl.dataset.empty = 'true';
    cardEl.classList.remove('battle-card--defeated', 'battle-card--pre-fight');
    cardEl.style.setProperty('--blood-fill', '0%');
    cardEl.innerHTML = `<p class="battle-empty">${emptyText}</p>`;
    return;
  }

  const hpToShow = currentHp ?? hero.maxHp;
  const hpRatio = hero.maxHp > 0 ? Math.max(0, Math.min(1, Number(hpToShow) / hero.maxHp)) : 0;
  const bloodFill = `${Math.round((1 - hpRatio) * 100)}%`;
  const isDefeated = Number(hpToShow) <= 0;
  cardEl.classList.toggle('battle-card--defeated', isDefeated);
  cardEl.style.setProperty('--blood-fill', bloodFill);

  cardEl.dataset.empty = 'false';

  const atkMax = hero.attackPower ?? '-';
  const defMax = hero.defensePower ?? '-';

  const hpBlock = battleHpBlockHtml(hpToShow, hero.maxHp, hpRatio);
  let statsBlock;
  if (rollMode) {
    const attackShown = rollMode.attackRoll != null ? String(rollMode.attackRoll) : '—';
    const defenseShown = rollMode.defenseRoll != null ? String(rollMode.defenseRoll) : '—';
    statsBlock = `
      <div class="battle-card-stats battle-card-stats--rolls battle-card-statline battle-card-statline--rolls">
        <p class="battle-stat-row">
          <strong>Attack roll:</strong>
          <span class="stat-roll-tile" title="1–${atkMax}">${attackShown}</span>
          <span class="stat-roll-range">d${atkMax}</span>
        </p>
        <p class="battle-stat-row">
          <strong>Defense roll:</strong>
          <span class="stat-roll-tile" title="1–${defMax}">${defenseShown}</span>
          <span class="stat-roll-range">d${defMax}</span>
        </p>
      </div>
    `;
  } else {
    statsBlock = `
      <div class="battle-card-stats battle-card-stats--powers">
        <p><strong>Attack Power:</strong> ${atkMax}</p>
        <p><strong>Defense Power:</strong> ${defMax}</p>
      </div>
    `;
  }

  cardEl.classList.toggle('battle-card--pre-fight', !rollMode);

  cardEl.innerHTML = `
    <p class="battle-card-name">${hero.name}</p>
    <div class="battle-card-avatar">
      <img src="${hero.imageUrl}" alt="${hero.name} hero art" />
    </div>
    ${statsBlock}
    ${hpBlock}
  `;
}

async function getHeroes() {
  const response = await fetch(`/api/matches/${matchId}/heroes`);
  const data = await readJson(response, 'Failed to load heroes.');
  heroes = data.heroes || [];
  return data;
}

async function createMatch(mode = 'single') {
  const response = await fetch(`/api/match/new?mode=${encodeURIComponent(mode)}`);
  const data = await readJson(response, 'Failed to create match.');
  matchId = data.matchId || data.id;
  return data;
}

async function joinMatch(inviteCode) {
  const response = await fetch(`/api/match/join/${encodeURIComponent(inviteCode)}`);
  const data = await readJson(response, 'Failed to join match.');
  return data;
}

async function startBattle() {
  const response = await fetch(`/api/matches/${matchId}/battle/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ heroId: selectedHeroId }),
  });
  const data = await readJson(response, 'Failed to start battle.');
  playerHero = data.playerHero ?? getSelectedHero();
  computerHero = data.computerHero ?? null;
  playerHp = data.playerHp;
  computerHp = data.computerHp;

  return data;
}

async function playRound() {
  const response = await fetch(`/api/matches/${matchId}/battle/round`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  const data = await readJson(response, 'Failed to play round.');
  playerHero = data.playerHero || playerHero;
  computerHero = data.computerHero || computerHero;
  playerHp = data.playerHp;
  computerHp = data.computerHp;
  return data;
}

async function resetBattle() {
  const response = await fetch(`/api/matches/${matchId}/battle/reset`, { method: 'POST' });
  const data = await readJson(response, 'Failed to reset battle.');
  playerHero = null;
  computerHero = null;
  playerHp = 0;
  computerHp = 0;
  return data;
}

function renderHeroes() {
  heroesGrid.innerHTML = '';
  syncStatusPanelVisibility();

  const battleStarted = Boolean(playerHero && computerHero);
  renderBattleCard(playerSlot, playerHero, 'Select a hero below', playerHp, battleStarted
    ? {
        attackRoll: lastRoundRolls?.playerAttack ?? null,
        defenseRoll: lastRoundRolls?.playerDefense ?? null,
      }
    : null);

  const opponentPlaceholder =
    selectedHeroId && !computerHero ? 'Click Start Battle' : '';
  renderBattleCard(computerSlot, computerHero, opponentPlaceholder, computerHp, battleStarted
    ? {
        attackRoll: lastRoundRolls?.computerAttack ?? null,
        defenseRoll: lastRoundRolls?.computerDefense ?? null,
      }
    : null);

  const actionState = getPrimaryActionState();
  primaryActionBtn.textContent = actionState.label;
  primaryActionBtn.disabled = actionState.disabled;
  primaryActionBtn.dataset.action = actionState.action;

  updateNextStepMessage();

  heroes.forEach((hero) => {
    const cardElement = heroTemplate.content.cloneNode(true);
    const article = cardElement.querySelector('.monster-card');
    article.dataset.heroId = String(hero.id);
    const image = cardElement.querySelector('.monster-image');
    image.src = hero.imageUrl;
    image.alt = `${hero.name} hero art`;
    cardElement.querySelector('.monster-name').textContent = hero.name;
    cardElement.querySelector('.stat-attack-power').textContent = hero.attackPower;
    cardElement.querySelector('.stat-defense-power').textContent = hero.defensePower;
    cardElement.querySelector('.stat-max-hp').textContent = hero.maxHp;

    const isSelected = selectedHeroId === hero.id;
    article.classList.toggle('selected', isSelected);

    heroesGrid.appendChild(cardElement);
  });
}

heroesGrid.addEventListener('click', (e) => {
  const article = e.target.closest('.monster-card');
  if (!article || !heroesGrid.contains(article)) return;
  const id = Number(article?.dataset.heroId);
  if (!Number.isFinite(id)) return;
  const hero = heroes.find((h) => h.id === id);
  if (!hero) return;

  if (gameMode === 'multi') {
    // Heroes are locked once the battle starts.
    if (lastMultiState && lastMultiState.phase !== 'lobby') return;
    selectHeroMulti(hero.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  selectedHeroId = hero.id;
  playerHero = hero;
  computerHero = null;
  playerHp = hero.maxHp;
  computerHp = 0;
  lastRoundRolls = null;
  statusMessage.textContent = '';
  renderHeroes();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

async function handleRollRound() {
  primaryActionBtn.classList.remove('is-rolling');
  // Force reflow so rapid clicks can retrigger the same animation class.
  void primaryActionBtn.offsetWidth;
  primaryActionBtn.classList.add('is-rolling');

  try {
    const dataPromise = playRound();
    const [data] = await Promise.all([dataPromise, delay(ROLL_SWEEP_MS)]);
    statusMessage.textContent = data.message || 'Round played.';
    if (
      Number.isFinite(data.playerAttackRoll)
      && Number.isFinite(data.playerDefenseRoll)
      && Number.isFinite(data.computerAttackRoll)
      && Number.isFinite(data.computerDefenseRoll)
    ) {
      lastRoundRolls = {
        playerAttack: data.playerAttackRoll,
        playerDefense: data.playerDefenseRoll,
        computerAttack: data.computerAttackRoll,
        computerDefense: data.computerDefenseRoll,
      };
    }
    renderHeroes();
    // Combat animations: dice jitter, damage flash + floating numbers, and a win banner.
    animateRoll(playerSlot);
    animateRoll(computerSlot);
    animateDamage(playerSlot, data.damageToPlayer);
    animateDamage(computerSlot, data.damageToComputer);
    if (data.outcome === 'player_win') showResultBanner('Victory!', 'win');
    else if (data.outcome === 'player_loss') showResultBanner('Defeat', 'lose');
    else if (data.outcome === 'draw') showResultBanner('Draw', 'draw');
  } catch (error) {
    showStatusError(error);
  } finally {
    setTimeout(() => {
      primaryActionBtn.classList.remove('is-rolling');
    }, 500);
  }
}

async function handleStartBattle() {
  if (!selectedHeroId) {
    statusMessage.textContent = 'Select a hero before starting battle.';
    return;
  }

  try {
    const data = await startBattle();
    statusMessage.textContent = 'Your opponent is ready. Roll to attack!';
    lastRoundRolls = null;
    renderHeroes();
  } catch (error) {
    showStatusError(error);
  }
}

primaryActionBtn.addEventListener('click', async () => {
  if (gameMode === 'multi') {
    await playRoundMulti();
    return;
  }

  if (primaryActionBtn.dataset.action === 'start') {
    await handleStartBattle();
    return;
  }

  await handleRollRound();
});

resetBtn.addEventListener('click', async () => {
  // In multiplayer there is no local reset — leaving means returning to the lobby.

  try {
    const data = await resetBattle();
    selectedHeroId = null;
    lastRoundRolls = null;
    statusMessage.textContent = data.message;
    if (gameMode === 'multi') {
      await enterMultiplayerGame()
      return;
    }
    renderHeroes();
  } catch (error) {
    showStatusError(error);
  }
});

// ===== Landing modal =====

function showLandingView(view) {
  landingViews.forEach((section) => {
    section.classList.toggle('is-hidden', section.dataset.view !== view);
  });
  if (view === 'join') inviteCodeInput?.focus();
}

function openOverlay() {
  if (!landingOverlay) return;
  landingOverlay.classList.add('is-open');
  landingOverlay.setAttribute('aria-hidden', 'false');
  showLandingView('home');
}

function closeOverlay() {
  if (!landingOverlay) return;
  landingOverlay.classList.remove('is-open');
  landingOverlay.setAttribute('aria-hidden', 'true');
}

// Load the chosen match into the board and dismiss the modal.
async function enterGame() {
  closeOverlay();
  await getHeroes();
  renderHeroes();
}

function reflectAuthState(name) {
  const loggedIn = Boolean(name);
  if (landingGreeting) {
    landingGreeting.textContent = loggedIn
      ? `Welcome back, ${name}! Ready to duel?`
      : 'Roll the dice. Battle for glory.';
  }
  landingAccountGuest?.classList.toggle('is-hidden', loggedIn);
  landingAccountUser?.classList.toggle('is-hidden', !loggedIn);
}

async function init() {
  try {
    const name = await checkAuth();
    renderGreeting(name);
    showHideMenuItems(name);
    reflectAuthState(name);
    openOverlay();
  } catch (error) {
    statusMessage.textContent =
      `${error.message} (Your /api routes still need implementation.)`;
    openOverlay();
  }
}

// Back / account navigation buttons inside the modal.
landingOverlay?.addEventListener('click', (e) => {
  const navButton = e.target.closest('[data-go]');
  if (!navButton || !landingOverlay.contains(navButton)) return;
  showLandingView(navButton.dataset.go);
});

// "Create Match" opens the mode picker rather than creating immediately.
createMatchBtn?.addEventListener('click', () => {
  if (createMatchStatus) createMatchStatus.textContent = '';
  showLandingView('create');
});

joinMatchBtn?.addEventListener('click', () => {
  joinStatus.textContent = '';
  showLandingView('join');
});

function setModeButtonsDisabled(disabled) {
  if (modeSingleBtn) modeSingleBtn.disabled = disabled;
  if (modeMultiBtn) modeMultiBtn.disabled = disabled;
}

// Single player vs computer — the original flow.
modeSingleBtn?.addEventListener('click', async () => {
  setModeButtonsDisabled(true);
  createMatchStatus.textContent = 'Creating match...';
  try {
    gameMode = 'single';
    await createMatch('single');
    createMatchStatus.textContent = '';
    await enterGame();
  } catch (error) {
    createMatchStatus.textContent = error.message;
  } finally {
    setModeButtonsDisabled(false);
  }
});

// Multiplayer — create the match, show the invite code, then wait for an opponent.
modeMultiBtn?.addEventListener('click', async () => {
  setModeButtonsDisabled(true);
  createMatchStatus.textContent = 'Creating match...';
  try {
    const data = await createMatch('multi');
    gameMode = 'multi';
    inviteCodeDisplay.textContent = data.inviteCode || '------';
    createMatchStatus.textContent = '';
    setInviteStatus('Waiting for an opponent to join…');
    showLandingView('invite');
    await beginMultiplayerSession(data.inviteCode);
  } catch (error) {
    createMatchStatus.textContent = error.message;
  } finally {
    setModeButtonsDisabled(false);
  }
});

copyInviteBtn?.addEventListener('click', async () => {
  const code = inviteCodeDisplay.textContent?.trim();
  if (!code || code === '------') return;
  try {
    await navigator.clipboard.writeText(code);
    copyInviteBtn.textContent = 'Copied!';
    setTimeout(() => { copyInviteBtn.textContent = 'Copy code'; }, 1500);
  } catch {
    copyInviteBtn.textContent = 'Press Ctrl+C to copy';
  }
});

// ===== Multiplayer client (polling-based) =====

function setInviteStatus(text) {
  if (inviteStatus) inviteStatus.textContent = text;
}

// Claim a seat for this session (host calls this after creating), then start polling.
async function beginMultiplayerSession(inviteCode) {
  try {
    const data = await joinMatch(inviteCode);
    if (data.seat) mySeat = data.seat;
    if (data.matchId) matchId = data.matchId;
  } catch (error) {
    // Seat-claim route isn't wired yet — surface it, but still poll so it works once it is.
    setInviteStatus(error.message);
  }
  startPolling();
}

// Joiner path: jump straight to the board (both seats are filled once they join).
async function enterMultiplayerGame({ seat } = {}) {
  gameMode = 'multi';
  inMultiGame = true;
  if (seat) mySeat = seat;
  closeOverlay();
  try {
    await getHeroes();
  } catch (error) {
    showStatusError(error);
  }
  startPolling();
}

async function fetchMatchState() {
  const response = await fetch(`/api/matches/${matchId}/state`);
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const err = new Error(data.message || `Could not load match state (HTTP ${response.status}).`);
    err.status = response.status;
    throw err;
  }
  return response.json();
}

function startPolling() {
  stopPolling();
  prevRender = null; // fresh render baseline so animations don't fire from stale deltas
  myPendingRoll = null;
  pollOnce();
  pollTimer = window.setInterval(pollOnce, POLL_MS);
}

function stopPolling() {
  if (pollTimer != null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

const ROUTES_TODO =
  'Multiplayer is ready on the front-end — implement GET /state, POST /select-hero and GET /join/:code to play.';

async function pollOnce() {
  try {
    const state = await fetchMatchState();
    await applyMultiState(state);
  } catch (error) {
    const text = error.status === 501 ? ROUTES_TODO : error.message;
    setInviteStatus(text);
    if (inMultiGame) statusMessage.textContent = text;
  }
}

async function applyMultiState(state) {
  if (!state || !state.seats) return;
  lastMultiState = state;
  if (state.youAre) mySeat = state.youAre;

  const bothJoined = state.seats.p1.occupied && state.seats.p2.occupied;

  if (!inMultiGame) {
    if (!bothJoined) {
      setInviteStatus('Waiting for an opponent to join…');
      return;
    }
    // Opponent arrived — leave the modal and show the board.
    inMultiGame = true;
    closeOverlay();
  }

  if (heroes.length === 0) {
    try {
      await getHeroes();
    } catch (error) {
      statusMessage.textContent = error.message;
      return;
    }
  }

  renderMultiplayer(state);

  if (state.phase === 'finished') {
    stopPolling();
  }
}

function rollsForSeat(lastRound, seat) {
  if (!lastRound) return null;
  return seat === 'p1'
    ? { attackRoll: lastRound.p1AttackRoll, defenseRoll: lastRound.p1DefenseRoll }
    : { attackRoll: lastRound.p2AttackRoll, defenseRoll: lastRound.p2DefenseRoll };
}

function multiOutcomeText(state, me) {
  if (state.outcome === 'draw') return 'The battle ended in a draw.';
  const iWon =
    (state.outcome === 'p1_win' && me === 'p1') || (state.outcome === 'p2_win' && me === 'p2');
  return iWon ? 'Victory! You win the duel.' : 'Defeat. Your opponent wins.';
}

// Per-round combat result from my perspective (mirrors the single-player message).
function multiRoundMessage(state, me) {
  const lr = state.lastRound;
  if (!lr) {
    return state.phase === 'in_progress' ? 'Battle on! Roll to attack.' : state.message || '';
  }
  const dealt = me === 'p1' ? lr.damageToP2 : lr.damageToP1;
  const taken = me === 'p1' ? lr.damageToP1 : lr.damageToP2;
  const damageLine = `${dealt} damage dealt, ${taken} damage taken.`;
  // On the final round the overall verdict (nextStepMessage) is what matters — don't
  // also claim a round win/loss, which can contradict it.
  if (state.phase === 'finished') return damageLine;
  const verdict =
    dealt > taken ? 'You won the round!' : dealt < taken ? 'You lost the round!' : 'The round was even.';
  return `${verdict} ${damageLine}`;
}

// Dynamic status line that reflects the commit-then-resolve flow.
function multiStatusMessage(state, me, mine, theirs) {
  if (state.phase === 'lobby') {
    return mine.ready ? 'Waiting for your opponent to choose a hero…' : 'Choose your hero below.';
  }
  if (state.phase === 'finished') {
    return multiRoundMessage(state, me);
  }
  if (mine.rolled && !theirs.rolled) return 'You committed your roll. Waiting for your opponent…';
  if (!mine.rolled && theirs.rolled) return 'Your opponent is ready — roll to resolve the round!';
  return state.lastRound ? multiRoundMessage(state, me) : 'Battle on! Roll to attack.';
}

function setSlotLabel(slotEl, baseText, rolled) {
  const label = slotEl?.querySelector('.battle-label');
  if (!label) return;
  label.innerHTML = rolled ? `${baseText}<span class="roll-flag">rolled ✓</span>` : baseText;
}

function renderMultiplayer(state) {
  const me = mySeat || 'p1';
  const opp = me === 'p1' ? 'p2' : 'p1';
  const mine = state.seats[me];
  const theirs = state.seats[opp];

  // Re-render only when something visible changed — polling fires every ~1.5s.
  const sig = JSON.stringify({
    phase: state.phase,
    outcome: state.outcome,
    you: me,
    mine: [mine.hp, mine.rolled, mine.hero?.id ?? null, mine.occupied],
    theirs: [theirs.hp, theirs.rolled, theirs.hero?.id ?? null, theirs.occupied],
    lastRound: state.lastRound,
    heroCount: heroes.length,
  });
  const prev = prevRender;
  if (prev && prev.sig === sig) return;

  statusPanel?.classList.remove('status-panel--collapsed');
  headerChooseMessage?.classList.add('is-hidden');

  // Once the round resolves my seat resets to not-rolled — drop the stale pending roll.
  if (!mine.rolled) myPendingRoll = null;

  // My card shows my committed roll the moment I roll; otherwise the last resolved round.
  const myRollMode =
    mine.rolled && myPendingRoll
      ? { attackRoll: myPendingRoll.attackRoll, defenseRoll: myPendingRoll.defenseRoll }
      : state.lastRound
      ? rollsForSeat(state.lastRound, me)
      : null;
  // The opponent's dice stay hidden until the round resolves (their "rolled ✓" flag shows intent).
  const oppRollMode = state.lastRound ? rollsForSeat(state.lastRound, opp) : null;

  renderBattleCard(playerSlot, mine.hero, 'Select a hero below', mine.hp, myRollMode);
  renderBattleCard(
    computerSlot,
    theirs.hero,
    theirs.occupied ? 'Opponent is choosing…' : 'Waiting for opponent…',
    theirs.hp,
    oppRollMode,
  );

  const liveRound = state.phase === 'in_progress';
  setSlotLabel(playerSlot, 'You', liveRound && mine.rolled);
  setSlotLabel(computerSlot, 'Opponent', liveRound && theirs.rolled);

  // Can only roll once per round, and only while the battle is live.
  const canRoll = state.phase === 'in_progress' && !mine.rolled;
  primaryActionBtn.dataset.action = 'roll';
  primaryActionBtn.disabled = !canRoll;
  primaryActionBtn.textContent =
    state.phase === 'finished' ? 'Battle over' : mine.rolled ? 'Waiting…' : 'Roll Round';

  statusMessage.textContent = multiStatusMessage(state, me, mine, theirs);
  goalLabel.textContent = 'Goal';
  goalText.textContent = "Reduce your opponent's HP to 0 before yours.";
  nextStepMessage.textContent = state.phase === 'finished' ? multiOutcomeText(state, me) : '';

  // Hero grid only changes between lobby/battle or when my pick changes.
  const myHeroId = mine.hero?.id ?? null;
  if (!prev || prev.phase !== state.phase || prev.myHeroId !== myHeroId || prev.heroCount !== heroes.length) {
    renderMultiHeroGrid(state, mine);
  }

  // ---- Animations: driven only by deltas vs the previous render ----
  const roundSig = state.lastRound ? JSON.stringify(state.lastRound) : '';
  const newRound = Boolean(roundSig) && roundSig !== (prev?.roundSig ?? '');
  if (newRound) {
    animateRoll(playerSlot);
    animateRoll(computerSlot);
    const myDmg = me === 'p1' ? state.lastRound.damageToP1 : state.lastRound.damageToP2;
    const oppDmg = me === 'p1' ? state.lastRound.damageToP2 : state.lastRound.damageToP1;
    animateDamage(playerSlot, myDmg);
    animateDamage(computerSlot, oppDmg);
  } else {
    // A fresh commit (round not yet resolved) gets a small dice jitter.
    if (mine.rolled && !prev?.mineRolled) animateRoll(playerSlot);
    if (theirs.rolled && !prev?.theirsRolled) animateRoll(computerSlot);
  }

  if (state.phase === 'finished' && prev?.phase !== 'finished') {
    const won = (state.outcome === 'p1_win' && me === 'p1') || (state.outcome === 'p2_win' && me === 'p2');
    const kind = state.outcome === 'draw' ? 'draw' : won ? 'win' : 'lose';
    showResultBanner(kind === 'win' ? 'Victory!' : kind === 'lose' ? 'Defeat' : 'Draw', kind);
  }

  prevRender = {
    sig,
    roundSig,
    phase: state.phase,
    myHeroId,
    mineRolled: mine.rolled,
    theirsRolled: theirs.rolled,
    heroCount: heroes.length,
  };
}

function renderMultiHeroGrid(state, mine) {
  heroesGrid.innerHTML = '';
  const myHeroId = mine.hero?.id ?? null;
  const lobby = state.phase === 'lobby';

  heroes.forEach((hero) => {
    const cardElement = heroTemplate.content.cloneNode(true);
    const article = cardElement.querySelector('.monster-card');
    article.dataset.heroId = String(hero.id);
    const image = cardElement.querySelector('.monster-image');
    image.src = hero.imageUrl;
    image.alt = `${hero.name} hero art`;
    cardElement.querySelector('.monster-name').textContent = hero.name;
    cardElement.querySelector('.stat-attack-power').textContent = hero.attackPower;
    cardElement.querySelector('.stat-defense-power').textContent = hero.defensePower;
    cardElement.querySelector('.stat-max-hp').textContent = hero.maxHp;
    article.classList.toggle('selected', myHeroId === hero.id);
    if (!lobby) article.classList.add('is-locked');
    heroesGrid.appendChild(cardElement);
  });
}

async function selectHeroMulti(heroId) {
  try {
    const response = await fetch(`/api/matches/${matchId}/select-hero`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ heroId }),
    });
    const data = await readJson(response, 'Failed to select hero.');
    await applyMultiState(data);
  } catch (error) {
    showStatusError(error);
  }
}

async function playRoundMulti() {
  // One roll per round: don't re-submit if this seat already committed.
  if (mySeat && lastMultiState?.seats?.[mySeat]?.rolled) return;

  primaryActionBtn.disabled = true;
  restartAnimation(primaryActionBtn, 'is-rolling', 500);

  try {
    const requestPromise = fetch(`/api/matches/${matchId}/battle/round`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const [response] = await Promise.all([requestPromise, delay(ROLL_SWEEP_MS)]);
    const data = await readJson(response, 'Failed to play round.');
    if (data.status === 'waiting') {
      // Show our own dice now, even though the round hasn't resolved yet.
      myPendingRoll = { attackRoll: data.playerAttackRoll, defenseRoll: data.playerDefenseRoll };
      statusMessage.textContent =
        `You rolled — ATK ${data.playerAttackRoll}, DEF ${data.playerDefenseRoll}. Waiting for your opponent…`;
    }
    // Whether the round is waiting on the opponent or fully resolved, re-poll for the
    // authoritative, seat-aware state (which also drives the animations).
    await pollOnce();
  } catch (error) {
    showStatusError(error);
  }
}

joinForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = inviteCodeInput.value.trim().toUpperCase();
  if (!code) return;

  const submitBtn = joinForm.querySelector('button');
  submitBtn.disabled = true;
  joinStatus.textContent = 'Joining match...';

  try {
    const data = await joinMatch(code);
    const joinedId = data.matchId || data.id;
    if (joinedId) {
      matchId = joinedId;
      joinStatus.textContent = '';
      // Joining by invite code always lands you in a multiplayer match.
      await enterMultiplayerGame({ seat: data.seat });
    } else {
      // Backend has not returned a match id yet (join route still a stub).
      joinStatus.textContent = data.message || 'Match found, but no match id was returned.';
    }
  } catch (error) {
    joinStatus.textContent = error.message;
  } finally {
    submitBtn.disabled = false;
  }
});

modalLoginForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.querySelector('#modal-login-username').value.trim();
  const password = document.querySelector('#modal-login-password').value.trim();
  const submitBtn = modalLoginForm.querySelector('button');

  modalLoginStatus.textContent = '';
  submitBtn.disabled = true;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      window.location.reload();
    } else {
      modalLoginStatus.textContent = data.error || 'Login failed. Please try again.';
      submitBtn.disabled = false;
    }
  } catch (error) {
    modalLoginStatus.textContent = 'Unable to connect. Please try again.';
    submitBtn.disabled = false;
  }
});

modalRegisterForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.querySelector('#modal-register-name').value.trim();
  const username = document.querySelector('#modal-register-username').value.trim();
  const password = document.querySelector('#modal-register-password').value.trim();
  const submitBtn = modalRegisterForm.querySelector('button');

  modalRegisterStatus.textContent = '';
  submitBtn.disabled = true;

  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ name, username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      window.location.reload();
    } else {
      modalRegisterStatus.textContent = data.error || 'Registration failed. Please try again.';
      submitBtn.disabled = false;
    }
  } catch (error) {
    modalRegisterStatus.textContent = 'Unable to connect. Please try again.';
    submitBtn.disabled = false;
  }
});

landingLogoutBtn?.addEventListener('click', logout);

init();