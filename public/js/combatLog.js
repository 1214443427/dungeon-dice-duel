// Inline combat log: parchment panel that types round results out RPG-style.

const combatLog = document.querySelector('#combat-log');
const combatLogText = document.querySelector('#combat-log-text');

const TYPE_SPEED_MS = 24;
let typeTimer = null;
let typeFullText = '';

export function finishTyping() {
  if (typeTimer != null) {
    window.clearInterval(typeTimer);
    typeTimer = null;
  }
  if (combatLogText) combatLogText.textContent = typeFullText;
  combatLog?.classList.remove('is-typing');
}

/** Hides and clears the log (new match / reset). */
export function hideCombatLog() {
  finishTyping();
  typeFullText = '';
  if (combatLogText) combatLogText.textContent = '';
  combatLog?.classList.remove('is-open');
  combatLog?.setAttribute('aria-hidden', 'true');
}

/** Types the given lines into the log one character at a time. */
export function narrateRound(lines) {
  if (!combatLog || !combatLogText) return;
  finishTyping();
  typeFullText = lines.filter(Boolean).join('\n');
  combatLogText.textContent = '';
  combatLog.classList.add('is-open', 'is-typing');
  combatLog.setAttribute('aria-hidden', 'false');

  let shown = 0;
  typeTimer = window.setInterval(() => {
    shown += 1;
    combatLogText.textContent = typeFullText.slice(0, shown);
    if (shown >= typeFullText.length) finishTyping();
  }, TYPE_SPEED_MS);
}

// Clicking the log skips the typing animation.
combatLog?.addEventListener('click', finishTyping);
