// Inline combat log: parchment panel that types round results out RPG-style.

const combatLog = document.querySelector('#combat-log');
const combatLogText = document.querySelector('#combat-log-text');
const combatLogVerdict = document.querySelector('#combat-log-verdict');
const combatLogAnnouncer = document.querySelector('#combat-log-announcer');

const TYPE_SPEED_MS = 24;
let typeTimer = null;
let typeFullText = '';

// Screen readers get each full line once, as an appended node (additions are
// announced individually, so a verdict right after a round line is not lost).
function announce(text) {
  if (!combatLogAnnouncer || !text) return;
  const line = document.createElement('p');
  line.textContent = text;
  combatLogAnnouncer.append(line);
}

export function finishTyping() {
  if (typeTimer != null) {
    window.clearInterval(typeTimer);
    typeTimer = null;
  }
  if (combatLogText) combatLogText.textContent = typeFullText;
  combatLog?.classList.remove('is-typing');
}

function clearVerdict() {
  if (!combatLogVerdict) return;
  combatLogVerdict.hidden = true;
  combatLogVerdict.textContent = '';
  combatLogVerdict.className = 'combat-log__verdict';
}

/** Shows the battle outcome inside the log. kind: 'win' | 'lose' | 'draw' */
export function showVerdict(text, kind) {
  if (!combatLog || !combatLogVerdict) return;
  combatLog.classList.add('is-open');
  combatLog.setAttribute('aria-hidden', 'false');
  combatLogVerdict.hidden = false;
  combatLogVerdict.textContent = text;
  combatLogVerdict.className = `combat-log__verdict combat-log__verdict--${kind}`;
  announce(text);
  // Force a reflow so the pop animation replays on repeat verdicts.
  void combatLogVerdict.offsetWidth;
  combatLogVerdict.classList.add('is-show');
}

/** Hides and clears the log (new match / reset). */
export function hideCombatLog() {
  finishTyping();
  clearVerdict();
  typeFullText = '';
  if (combatLogText) combatLogText.textContent = '';
  combatLogAnnouncer?.replaceChildren(); // removals are not announced
  combatLog?.classList.remove('is-open');
  combatLog?.setAttribute('aria-hidden', 'true');
}

/** Types the given lines into the log one character at a time. */
export function narrateRound(lines) {
  if (!combatLog || !combatLogText) return;
  finishTyping();
  clearVerdict(); // a fresh round replaces any earlier outcome
  typeFullText = lines.filter(Boolean).join('\n');
  combatLogText.textContent = '';
  combatLog.classList.add('is-open', 'is-typing');
  combatLog.setAttribute('aria-hidden', 'false');
  combatLogAnnouncer?.replaceChildren(); // drop already-read lines from past rounds
  announce(typeFullText);

  let shown = 0;
  typeTimer = window.setInterval(() => {
    shown += 1;
    combatLogText.textContent = typeFullText.slice(0, shown);
    if (shown >= typeFullText.length) finishTyping();
  }, TYPE_SPEED_MS);
}

// Clicking the log skips the typing animation.
combatLog?.addEventListener('click', finishTyping);
