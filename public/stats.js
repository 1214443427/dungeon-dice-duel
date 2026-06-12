// Stats page: aggregates the per-match run rows from /api/auth/me/stats into
// summary tiles, a win-rate donut, a match-history bar chart, and a run log.

const summaryEl = document.getElementById('stats-summary');
const donutEl = document.getElementById('winrate-donut');
const historyEl = document.getElementById('history-chart');
const historyHint = document.getElementById('history-hint');
const dashboard = document.getElementById('runs-dashboard');
const signinPrompt = document.getElementById('stats-signin');

async function readJson(response, fallbackMessage) {
  const bodyText = await response.text();
  let data;

  try {
    data = bodyText ? JSON.parse(bodyText) : {};
  } catch {
    throw new Error(`${fallbackMessage} (HTTP ${response.status})`);
  }

  if (!response.ok) {
    throw new Error(data.message || data.error || `${fallbackMessage} (HTTP ${response.status})`);
  }

  return data;
}

// ===== Aggregation =====

function aggregate(runs) {
  const totals = runs.reduce(
    (acc, run) => {
      acc.battles += run.total_battles ?? 0;
      acc.wins += run.wins ?? 0;
      acc.losses += run.losses ?? 0;
      return acc;
    },
    { battles: 0, wins: 0, losses: 0 },
  );
  const decided = totals.wins + totals.losses;
  totals.winRate = decided > 0 ? totals.wins / decided : null;
  totals.matches = runs.length;
  return totals;
}

function formatDate(createdAt) {
  if (!createdAt) return '—';
  const date = new Date(createdAt);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
}

// ===== Renderers =====

function tile(label, value) {
  return `
    <div class="stat-tile">
      <span class="stat-tile__value">${value}</span>
      <span class="stat-tile__label">${label}</span>
    </div>
  `;
}

function renderSummary(totals) {
  const rate = totals.winRate == null ? '—' : `${Math.round(totals.winRate * 100)}%`;
  summaryEl.innerHTML = [
    tile('Matches', totals.matches),
    tile('Battles', totals.battles),
    tile('Victories', totals.wins),
    tile('Defeats', totals.losses),
    tile('Win Rate', rate),
  ].join('');
}

function renderDonut(totals) {
  if (totals.winRate == null) {
    donutEl.innerHTML = '<p class="stats-empty">No battles fought yet.</p>';
    return;
  }
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const winLength = (totals.winRate * circumference).toFixed(1);
  const percent = Math.round(totals.winRate * 100);
  donutEl.innerHTML = `
    <svg viewBox="0 0 120 120" role="img" aria-label="Win rate ${percent} percent">
      <circle class="donut-track" cx="60" cy="60" r="${radius}" />
      <circle
        class="donut-fill"
        cx="60" cy="60" r="${radius}"
        stroke-dasharray="${winLength} ${circumference.toFixed(1)}"
        transform="rotate(-90 60 60)"
      />
      <text class="donut-value" x="60" y="60" text-anchor="middle">${percent}%</text>
      <text class="donut-sub" x="60" y="78" text-anchor="middle">${totals.wins}W · ${totals.losses}L</text>
    </svg>
  `;
}

function renderHistory(runs) {
  const recent = runs.slice(-12); // oldest → newest of the last 12 matches
  if (recent.length === 0) {
    historyEl.innerHTML = '<p class="stats-empty">No matches yet.</p>';
    return;
  }
  const tallest = Math.max(...recent.map((run) => Math.max(run.wins ?? 0, run.losses ?? 0)), 1);

  historyEl.innerHTML = recent
    .map((run) => {
      const wins = run.wins ?? 0;
      const losses = run.losses ?? 0;
      return `
        <div class="history-col" title="Match #${run.id} — ${wins}W ${losses}L">
          <div class="history-col__bars">
            <span class="history-seg history-seg--win" style="height: ${(wins / tallest) * 100}%"></span>
            <span class="history-seg history-seg--loss" style="height: ${(losses / tallest) * 100}%"></span>
          </div>
          <span class="history-col__label">#${run.id}</span>
        </div>
      `;
    })
    .join('');
  historyHint.innerHTML = `Last ${recent.length} matches —
    <span class="legend-dot legend-dot--win" aria-hidden="true"></span> victories,
    <span class="legend-dot legend-dot--loss" aria-hidden="true"></span> defeats.`;
}

function renderRunLog(runs) {
  // Newest first.
  dashboard.innerHTML = [...runs]
    .reverse()
    .map((run) => {
      const wins = run.wins ?? 0;
      const losses = run.losses ?? 0;
      const battles = run.total_battles ?? 0;
      const decided = wins + losses;
      const pct = decided > 0 ? Math.round((wins / decided) * 100) : 0;
      return `
        <div class="run-row">
          <span class="run-row__id">#${run.id}</span>
          <span class="run-row__date">${formatDate(run.created_at)}</span>
          <span class="run-row__record">
            <strong class="run-win">${wins}W</strong> · <strong class="run-loss">${losses}L</strong>
          </span>
          <span class="run-row__bar" title="${pct}% won">
            <span class="run-row__bar-fill" style="width: ${pct}%"></span>
          </span>
          <span class="run-row__battles">${battles} battle${battles === 1 ? '' : 's'}</span>
        </div>
      `;
    })
    .join('');
}

// ===== Empty / error states =====

function renderMessage(message) {
  renderSummary(aggregate([]));
  donutEl.innerHTML = `<p class="stats-empty">${message}</p>`;
  historyEl.innerHTML = `<p class="stats-empty">${message}</p>`;
  dashboard.innerHTML = `<p class="stats-empty">${message}</p>`;
  historyHint.textContent = '';
}

// Guests get a sign-in prompt instead of a zeroed-out dashboard.
function renderSignedOut() {
  document.querySelectorAll('[data-requires-auth]').forEach((el) => {
    el.hidden = true;
  });
  if (signinPrompt) signinPrompt.hidden = false;
}

// ===== Load =====

async function getStats() {
  try {
    const res = await fetch('/api/auth/me/stats');
    if (res.status === 401) {
      renderSignedOut();
      return;
    }
    const data = await readJson(res, 'Failed to load stats.');
    const runs = Array.isArray(data) ? data : [];

    if (runs.length === 0) {
      renderMessage('No battles fought yet. Enter the dungeon!');
      return;
    }

    const totals = aggregate(runs);
    renderSummary(totals);
    renderDonut(totals);
    renderHistory(runs);
    renderRunLog(runs);
  } catch (error) {
    console.error('Error fetching stats:', error);
    renderMessage(`Could not load stats: ${error.message}`);
  }
}

getStats();
