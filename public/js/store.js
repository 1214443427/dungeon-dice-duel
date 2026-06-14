// The single client-side copy of the game, for single player AND multiplayer.
// Everything renders from `game.state` (the server's MatchState); the only
// client-local additions are the match context and the not-yet-confirmed pick.

export const game = {
  matchId: null,
  mode: null, // 'single' | 'multi'
  mySeat: 'p1', // from state.youAre when the server knows our seat
  heroes: [],
  selectedHeroId: null, // local pick, before confirming via start/select-hero
  state: null, // latest MatchState
  prevRender: null, // render dedupe + animation-delta snapshot
};

const listeners = [];

export function onStateChange(listener) {
  listeners.push(listener);
}

/** Accept an authoritative MatchState (HTTP response or WS push) and notify. */
export function applyState(state) {
  // console.log('applying state', state)
  if (!state || !state.seats) return;
  const prevState = game.state;
  if (prevState && prevState.seq > state.seq) return;
  game.state = state;
  if (state.youAre) game.mySeat = state.youAre;
  listeners.forEach((listener) => listener(state));
}

/** Start fresh for a new match. */
export function resetMatchContext({ mode, matchId }) {
  game.mode = mode;
  game.matchId = matchId;
  game.heroes = [];
  game.selectedHeroId = null;
  game.state = null;
  game.prevRender = null;
}
