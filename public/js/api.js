// HTTP layer. Every battle endpoint returns the unified MatchState; errors are
// thrown as Error objects with a readable message and a `status` code.

async function readJson(response, fallbackMessage) {
  const bodyText = await response.text();
  let data;

  try {
    data = bodyText ? JSON.parse(bodyText) : {};
  } catch {
    const err = new Error(`${fallbackMessage} (HTTP ${response.status})`);
    err.status = response.status;
    throw err;
  }

  if (!response.ok) {
    const err = new Error(data.message || data.error || `${fallbackMessage} (HTTP ${response.status})`);
    err.status = response.status;
    throw err;
  }

  return data;
}

function postJson(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
}

export async function createMatch(mode = 'single') {
  const response = await fetch(`/api/match/new?mode=${encodeURIComponent(mode)}`);
  return readJson(response, 'Failed to create match.');
}

export async function joinMatch(inviteCode) {
  const response = await postJson(`/api/match/join/${encodeURIComponent(inviteCode)}`);
  return readJson(response, 'Failed to join match.');
}

export async function getHeroes(matchId) {
  const response = await fetch(`/api/matches/${matchId}/heroes`);
  const data = await readJson(response, 'Failed to load heroes.');
  return data.heroes || [];
}

export async function fetchState(matchId) {
  const response = await fetch(`/api/matches/${matchId}/state`);
  return readJson(response, 'Could not load match state.');
}

/** Single player: lock in a hero and summon the computer. Returns MatchState. */
export async function startBattle(matchId, heroId) {
  const response = await postJson(`/api/matches/${matchId}/battle/start`, { heroId });
  return readJson(response, 'Failed to start battle.');
}

/** Multiplayer: lock in a hero for my seat. Returns MatchState. */
export async function selectHero(matchId, heroId) {
  const response = await postJson(`/api/matches/${matchId}/select-hero`, { heroId });
  return readJson(response, 'Failed to select hero.');
}

/** Both modes: commit my roll (multi) or resolve the round (single). Returns MatchState. */
export async function playRound(matchId) {
  const response = await postJson(`/api/matches/${matchId}/battle/round`);
  return readJson(response, 'Failed to play round.');
}

/** Concede the duel; the opponent wins. Returns MatchState. */
export async function forfeitMatch(matchId) {
  const response = await postJson(`/api/matches/${matchId}/battle/forfeit`);
  return readJson(response, 'Failed to forfeit match.');
}

export async function resetBattle(matchId, answer = true) {
  const response = await postJson(`/api/matches/${matchId}/battle/reset`, { answer });
  const data = await readJson(response, 'Failed to reset battle.');
  // The reset endpoint wraps the state with the request status: { result, state }.
  return data.state ?? data;
}

export async function getActiveMatchId() {
  const response = await fetch(`/api/match/active`);
  const data = await readJson(response, 'Failed to find match.')
  return data
}