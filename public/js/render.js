// One render pipeline for both modes, reading the store's MatchState.
// Re-renders only when something visible changed; animations and combat-log
// narration are driven by deltas against the previous render.

import { game } from './store.js';
import { narrateRound } from './combatLog.js';

const primaryActionBtn = document.querySelector('#roll-panel-btn');
const resetBtn = document.querySelector('#reset-btn');
const resetOverlay = document.querySelector('#reset-confirm');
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

export function showStatus(text) {
  statusMessage.textContent = text;
}

// ===== Animations =====

function restartAnimation(el, className, clearAfterMs) {
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth; // force reflow so the animation can replay
  el.classList.add(className);
  if (clearAfterMs) setTimeout(() => el.classList.remove(className), clearAfterMs);
}

/** Sweep highlight across the roll button while a roll is in flight. */
export function sweepRollButton() {
  restartAnimation(primaryActionBtn, 'is-rolling', 500);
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

// ===== Battle cards =====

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

function setSlotLabel(slotEl, baseText, rolled) {
  const label = slotEl?.querySelector('.battle-label');
  if (!label) return;
  label.innerHTML = rolled ? `${baseText}<span class="roll-flag">rolled ✓</span>` : baseText;
}

function rollsForSeat(lastRound, seat) {
  if (!lastRound) return null;
  return seat === 'p1'
    ? { attackRoll: lastRound.p1AttackRoll, defenseRoll: lastRound.p1DefenseRoll }
    : { attackRoll: lastRound.p2AttackRoll, defenseRoll: lastRound.p2DefenseRoll };
}

// ===== Messages =====

function outcomeText(state, me) {
  if (state.outcome === 'draw') return 'The battle ended in a draw.';
  const iWon =
    (state.outcome === 'p1_win' && me === 'p1') || (state.outcome === 'p2_win' && me === 'p2');
  return iWon ? 'Victory! You win the duel.' : 'Defeat. Your opponent wins.';
}

// Per-round combat result from my perspective.
function roundMessage(state, me) {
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

// Status line covering both modes and the multiplayer commit-then-resolve flow.
function statusText(state, me, mine, theirs, single) {
  // A pending restart request overrides everything else.
  if (!single && state.resetRequest?.requested) {
    return state.resetRequest.requester === me
      ? 'Restart requested — waiting for your opponent to respond…'
      : 'Your opponent wants to restart the match.';
  }
  if (state.phase === 'lobby') {
    if (single) {
      return game.selectedHeroId
        ? 'Click Start Battle to summon an opponent.'
        : 'Choose your hero below.';
    }
    return mine.ready ? 'Waiting for your opponent to choose a hero…' : 'Choose your hero below.';
  }
  if (state.phase === 'finished') {
    return roundMessage(state, me);
  }
  if (mine.rolled && !theirs.rolled) return 'You committed your roll. Waiting for your opponent…';
  if (!mine.rolled && theirs.rolled) return 'Your opponent is ready — roll to resolve the round!';
  return state.lastRound ? roundMessage(state, me) : 'Battle on! Roll to attack.';
}

// ===== Action button matrix =====

function actionButtonState(state, mine, single) {
  if (state.phase === 'lobby') {
    const label = single ? 'Start Battle' : 'Select Hero';
    if (!single && mine.ready) return { label: 'Waiting…', disabled: true, action: 'start' };
    return { label, disabled: !game.selectedHeroId, action: 'start' };
  }
  if (state.phase === 'in_progress') {
    return mine.rolled
      ? { label: 'Waiting…', disabled: true, action: 'roll' }
      : { label: 'Roll Round', disabled: false, action: 'roll' };
  }
  // finished
  return single
    ? { label: 'New opponent', disabled: false, action: 'start' }
    : { label: 'Battle over', disabled: true, action: 'none' };
}

// ===== Hero grid =====

function renderHeroGrid(selectedId, locked) {
  heroesGrid.innerHTML = '';
  game.heroes.forEach((hero) => {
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
    article.classList.toggle('selected', selectedId === hero.id);
    if (locked) article.classList.add('is-locked');
    heroesGrid.appendChild(cardElement);
  });
}

// ===== Main render =====

export function render() {
  const state = game.state;
  if (!state || !state.seats) return;

  const single = game.mode !== 'multi';
  const me = game.mySeat || 'p1';
  const opp = me === 'p1' ? 'p2' : 'p1';
  const mine = state.seats[me];
  const theirs = state.seats[opp];
  const lobby = state.phase === 'lobby';
  const resetRequest = state.resetRequest || {requested: false}

  const sig = JSON.stringify({
    phase: state.phase,
    outcome: state.outcome,
    you: me,
    mode: game.mode,
    selected: game.selectedHeroId,
    yourRolls: state.yourRolls,
    mine: [mine.hp, mine.rolled, mine.hero?.id ?? null, mine.occupied],
    theirs: [theirs.hp, theirs.rolled, theirs.hero?.id ?? null, theirs.occupied],
    lastRound: state.lastRound,
    heroCount: game.heroes.length,
    resetRequest: resetRequest
  });
  const prev = game.prevRender;
  if (prev && prev.sig === sig) return;

  // Status panel stays collapsed in single player until a hero is picked.
  const panelVisible = !single || !lobby || Boolean(game.selectedHeroId || mine.hero);
  statusPanel?.classList.toggle('status-panel--collapsed', !panelVisible);
  headerChooseMessage?.classList.toggle('is-hidden', panelVisible);

  // Hero selection is hidden during battle; in single player it returns on
  // 'finished' so a new hero can be picked for the rematch.
  const hideGrid = state.phase === 'in_progress' || (!single && state.phase === 'finished');
  heroesGrid.classList.toggle('is-hidden', hideGrid);

  // -- Battle cards --
  const selectedHero = game.heroes.find((h) => h.id === game.selectedHeroId) ?? null;
  const myHero = mine.hero ?? selectedHero;
  const myHp = mine.hero ? mine.hp : selectedHero?.maxHp ?? null;

  // My card shows my committed dice the moment I roll; otherwise the last
  // resolved round. The opponent's dice stay hidden until the round resolves.
  const myRollMode =
    mine.rolled && state.yourRolls
      ? { attackRoll: state.yourRolls.attackRoll, defenseRoll: state.yourRolls.defenseRoll }
      : state.lastRound
      ? rollsForSeat(state.lastRound, me)
      : null;
  const oppRollMode = state.lastRound ? rollsForSeat(state.lastRound, opp) : null;

  renderBattleCard(playerSlot, myHero, 'Select a hero below', myHp, myRollMode);
  const oppEmptyText = single
    ? 'Click Start Battle'
    : theirs.occupied
    ? 'Opponent is choosing…'
    : 'Waiting for opponent…';
  renderBattleCard(computerSlot, theirs.hero, oppEmptyText, theirs.hp, oppRollMode);

  const liveRound = state.phase === 'in_progress';
  setSlotLabel(playerSlot, 'You', liveRound && mine.rolled);
  setSlotLabel(computerSlot, single ? 'Computer' : 'Opponent', liveRound && theirs.rolled);

  // -- Action button --
  const btn = actionButtonState(state, mine, single);
  primaryActionBtn.textContent = btn.label;
  primaryActionBtn.disabled = btn.disabled;
  primaryActionBtn.dataset.action = btn.action;

  // -- Messages --
  statusMessage.textContent = statusText(state, me, mine, theirs, single);
  goalLabel.textContent = 'Goal';
  goalText.textContent = "Reduce your opponent's HP to 0 before yours.";
  nextStepMessage.textContent = state.phase === 'finished' ? outcomeText(state, me) : '';

  // -- Hero grid (only when its inputs changed) --
  const myHeroId = mine.hero?.id ?? null;
  const gridSelectedId = game.selectedHeroId ?? myHeroId;
  if (
    !prev
    || prev.phase !== state.phase
    || prev.myHeroId !== myHeroId
    || prev.gridSelectedId !== gridSelectedId
    || prev.heroCount !== game.heroes.length
  ) {
    renderHeroGrid(gridSelectedId, !single && !lobby);
  }

  // -- Animations + narration: driven only by deltas vs the previous render --
  const roundSig = state.lastRound ? JSON.stringify(state.lastRound) : '';
  const newRound = Boolean(roundSig) && roundSig !== (prev?.roundSig ?? '');
  if (newRound) {
    animateRoll(playerSlot);
    animateRoll(computerSlot);
    const myDmg = me === 'p1' ? state.lastRound.damageToP1 : state.lastRound.damageToP2;
    const oppDmg = me === 'p1' ? state.lastRound.damageToP2 : state.lastRound.damageToP1;
    animateDamage(playerSlot, myDmg);
    animateDamage(computerSlot, oppDmg);
    // Only narrate rounds resolved while watching — not stale rounds replayed on (re)join.
    if (prev) {
      const myRolls = rollsForSeat(state.lastRound, me);
      const oppRolls = rollsForSeat(state.lastRound, opp);
      narrateRound([
        `You rolled — Attack ${myRolls.attackRoll}, Defense ${myRolls.defenseRoll}.`,
        `Opponent rolled — Attack ${oppRolls.attackRoll}, Defense ${oppRolls.defenseRoll}.`,
        `You dealt ${oppDmg} damage and took ${myDmg} damage.`,
        state.phase === 'finished' ? outcomeText(state, me) : '',
      ]);
    }
  } else {
    // A fresh commit (round not yet resolved) gets a dice jitter and a pending note.
    if (mine.rolled && !prev?.mineRolled) {
      animateRoll(playerSlot);
      if (state.yourRolls) {
        narrateRound([
          `You rolled — Attack ${state.yourRolls.attackRoll}, Defense ${state.yourRolls.defenseRoll}.`,
          'Waiting for your opponent to roll…',
        ]);
      }
    }
    if (theirs.rolled && !prev?.theirsRolled) animateRoll(computerSlot);
  }

  // -- Restart request: project it onto the UI; index.js owns the responses --
  const theyRequestedReset = !single && resetRequest.requested && resetRequest.requester !== me;
  resetOverlay?.classList.toggle('is-open', theyRequestedReset);
  resetOverlay?.setAttribute('aria-hidden', String(!theyRequestedReset));
  // While a request is pending, the header button is parked: the requester
  // shouldn't re-request and the responder should answer via the dialog.
  if (resetBtn) resetBtn.disabled = !single && resetRequest.requested;

  if (state.phase === 'finished' && prev?.phase !== 'finished') {
    const won = (state.outcome === 'p1_win' && me === 'p1') || (state.outcome === 'p2_win' && me === 'p2');
    const kind = state.outcome === 'draw' ? 'draw' : won ? 'win' : 'lose';
    showResultBanner(kind === 'win' ? 'Victory!' : kind === 'lose' ? 'Defeat' : 'Draw', kind);
  }

  game.prevRender = {
    sig,
    roundSig,
    phase: state.phase,
    myHeroId,
    gridSelectedId,
    mineRolled: mine.rolled,
    theirsRolled: theirs.rolled,
    heroCount: game.heroes.length,
  };
}
