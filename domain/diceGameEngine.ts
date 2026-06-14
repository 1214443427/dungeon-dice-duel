export type GameMode = 'single' | 'multi';
export type Seat = 'p1' | 'p2';
export type MatchPhase = 'lobby' | 'in_progress' | 'finished';

export type Engine = {
    getMode: () => GameMode;
    getHeroes: () => Hero[];
    getHeroById: (heroId: number | string) => Hero | null;
    chooseComputerHero: (playerHeroId: number | string) => Hero | null;
    /** Single-player: human (p1) picks a hero, computer (p2) is auto-chosen. */
    startBattle: (playerHeroId: number | string, token?: string, runId? :number) => StartBattleResult;
    playRound: (token: string) => PlayRoundResult;
    resetBattle: () => void;
    /** Multiplayer: claim an open human seat for the given token. */
    joinSeat: (token: string, runId?:number) => JoinSeatResult;
    /** Multiplayer: the seat owned by `token` selects a hero. */
    selectHero: (token: string, heroId: number | string) => SelectHeroResult;
    /** Neutral, perspective-aware snapshot for polling. Pass the caller's token to populate `youAre`. */
    getState: (token?: string | null, forfeit? : boolean) => MatchState;
    getRunIds: () => {p1RunId: number|undefined, p2RunId: number|undefined}
    requestReset: (token: string, answer?:boolean) => ResetResult
    forfeitMatch: (token: string) => MatchOutcome | EngineError;
    disconnect: (token: string) => boolean | EngineError;
    reconnect: (token: string) => boolean | EngineError;
}

export interface Hero {
  id: number;
  name: string;
  attackPower: number;
  defensePower: number;
  maxHp: number;
  imageUrl: string;
}

/** Legacy outcome, relative to the human "player" (p1). Used by the single-player API. */
export type BattleOutcome = 'draw' | 'player_win' | 'player_loss' | 'ongoing';

/** Neutral outcome used by the multiplayer match state. */
export type MatchOutcome = 'ongoing' | 'p1_win' | 'p2_win' | 'draw' | 'p1_forfeit' | 'p2_forfeit';

/** Stable, machine-readable reason an engine operation failed. */
export type EngineErrorCode =
  | 'HERO_NOT_FOUND'
  | 'NO_OPPONENT'
  | 'BATTLE_NOT_STARTED'
  | 'BATTLE_OVER'
  | 'BATTLE_ALREADY_STARTED'
  | 'NOT_MULTIPLAYER'
  | 'MATCH_FULL'
  | 'NOT_JOINED'
  | 'NOT_SINGLE_PLAYER'
  ;

/** Error shape returned by every engine operation. `code` drives logic; `error` is for display. */
export interface EngineError {
  code: EngineErrorCode;
  error: string;
}

export type StartBattleResult =
  | {
      playerHero: Hero;
      computerHero: Hero;
      playerHp: number;
      computerHp: number;
    }
  | EngineError;

export type PlayRoundResult =
  | {
      status: "ok";
      playerHero: Hero;
      computerHero: Hero;
      playerAttackRoll: number;
      computerAttackRoll: number;
      playerDefenseRoll: number;
      computerDefenseRoll: number;
      damageToComputer: number;
      damageToPlayer: number;
      playerHp: number;
      computerHp: number;
      outcome: MatchOutcome;
      youAre: Seat | null;
      message: string;
    }
  | {
      status: "error";
      error: EngineError;
    } 
  | {
      status: "waiting";
      playerAttackRoll: number;
      playerDefenseRoll: number;
  }
    

export type JoinSeatResult = { seat: Seat; state: MatchState } | EngineError;

export type SelectHeroResult = { seat: Seat; state: MatchState } | EngineError;

export type ResetResult = { 
  status: "requested" | "success" | "failed" | "canceled"; 
  state: MatchState 
} | EngineError

/** Neutral, four-dice result of a single round (p1 vs p2). */
export interface RoundRolls {
  p1AttackRoll: number;
  p1DefenseRoll: number;
  p2AttackRoll: number;
  p2DefenseRoll: number;
  damageToP1: number;
  damageToP2: number;
}

export interface PublicSeat {
  seat: Seat;
  occupied: boolean;
  isComputer: boolean;
  ready: boolean;
  /** Has this seat committed a roll for the current (not yet resolved) round? */
  rolled: boolean;
  hero: Hero | null;
  hp: number;
  maxHp: number;
  disconnected: boolean;
  runId?: number;
}

export interface MatchState {
  seq: number; //keeps track of the current match state, so early states are discarded if arrived late.
  mode: GameMode;
  phase: MatchPhase;
  outcome: MatchOutcome;
  seats: { p1: PublicSeat; p2: PublicSeat };
  lastRound: RoundRolls | null;
  /** Which seat the requesting token occupies, if any. */
  youAre: Seat | null;
  /** The caller's own committed dice for the current, not-yet-resolved round. */
  yourRolls: DiceRolls | null;
  message: string;
  resetRequest: ResetRequest;
}

interface ResetRequest {
  requested: boolean,
  requester: Seat | null,
  /** The previous request was declined; cleared on the next request, accept, or resolved round. */
  declined: boolean,
}

interface SeatState {
  token: string | null; // occupant identifier; 'computer' for the AI seat
  isComputer: boolean;
  hero: Hero | null;
  hp: number;
  rolled: boolean,
  rolls: DiceRolls,
  disconnected: boolean;
  runId?: number;
}

export interface DiceRolls {
  attackRoll: number,
  defenseRoll: number,
}

const COMPUTER_TOKEN = 'computer';

function rollPower(power: number): number {
  return Math.floor(Math.random() * power) + 1;
}

export function createDiceGameEngine(heroes: Hero[], mode: GameMode = 'single'):Engine {
  const seats: Record<Seat, SeatState> = {
    p1: {
      token: null,
      isComputer: false,
      hero: null,
      hp: 0,
      rolled: false,
      rolls: { attackRoll: 0, defenseRoll: 0 },
      disconnected: false,
    },
    // In single-player the second seat is always the computer.
    p2: {
      token: mode === 'single' ? COMPUTER_TOKEN : null,
      isComputer: mode === 'single',
      hero: null,
      hp: 0,
      rolled: false,
      rolls: { attackRoll: 0, defenseRoll: 0 },
      disconnected: false,
    },
  };
  let phase: MatchPhase = 'lobby';
  let lastRound: RoundRolls | null = null;
  let resetRequest: ResetRequest = { requested: false, requester: null, declined: false };
  let seq = 0;

  const getMode = (): GameMode => mode;

  const getHeroes = (): Hero[] => heroes;

  const getHeroById = (heroId: number | string): Hero | null => {
    const id = Number(heroId);
    return heroes.find((hero) => hero.id === id) || null;
  };

  const chooseComputerHero = (playerHeroId: number | string): Hero | null => {
    const pool = heroes.filter((hero) => hero.id !== Number(playerHeroId));
    if (pool.length === 0) return null;
    return pool[Math.floor(Math.random() * pool.length)] || null;
  };

  const seatForToken = (token: string): Seat | null => {
    if (seats.p1.token === token) return 'p1';
    if (seats.p2.token === token) return 'p2';
    return null;
  };

  const bothHeroesChosen = (): boolean => Boolean(seats.p1.hero && seats.p2.hero);

  const neutralOutcome = (forfeit?: boolean): MatchOutcome => {
    if (!bothHeroesChosen() || phase === 'lobby') return 'ongoing';
    const p1Dead = seats.p1.hp <= 0;
    const p2Dead = seats.p2.hp <= 0;
    if (p1Dead && p2Dead) return 'draw';
    if (forfeit){
      if (p2Dead) return 'p2_forfeit';
      if (p1Dead) return 'p1_forfeit';
    }
    if (p2Dead) return 'p1_win';
    if (p1Dead) return 'p2_win';
    return 'ongoing';
  };

  // Shared dice resolution: rolls four dice, applies damage, advances phase.

  const rollDices = (player: Seat) => {
    const playerObj = seats[player]
    if(playerObj.rolled){
      return playerObj.rolls
    }
    const attackRoll = rollPower(playerObj.hero!.attackPower);
    const defenseRoll = rollPower(playerObj.hero!.defensePower);
    playerObj.rolled = true;
    playerObj.rolls = {attackRoll, defenseRoll}
    seq += 1;
    return {
      attackRoll,
      defenseRoll
    }
  }

  const resolveRound = (
    ): RoundRolls => {
    const p1 = seats.p1;
    const p2 = seats.p2;

    const p1AttackRoll = p1.rolls.attackRoll
    const p1DefenseRoll = p1.rolls.defenseRoll
    const p2AttackRoll = p2.rolls.attackRoll 
    const p2DefenseRoll = p2.rolls.defenseRoll

    const damageToP2 = Math.max(0, p1AttackRoll - p2DefenseRoll);
    const damageToP1 = Math.max(0, p2AttackRoll - p1DefenseRoll);

    p2.hp = Math.max(0, p2.hp - damageToP2);
    p1.hp = Math.max(0, p1.hp - damageToP1);
    p1.rolled = false
    p2.rolled = false
    resetRequest.declined = false // combat moved on; drop the stale notice

    if (p1.hp <= 0 || p2.hp <= 0) {
      phase = 'finished';
    }

    seq += 1;
    lastRound = {
      p1AttackRoll,
      p1DefenseRoll,
      p2AttackRoll,
      p2DefenseRoll,
      damageToP1,
      damageToP2,
    };
    return lastRound;
  };

  // ===== Single-player API (p1 = human, p2 = computer) =====

  const startBattle = (playerHeroId: number | string, token?: string, runId? :number): StartBattleResult => {
    if(getMode()!=='single'){
      return { code: 'NOT_SINGLE_PLAYER', error: 'Mode mismatch.' };
    }
    
    const playerHero = getHeroById(playerHeroId);
    if (!playerHero) {
      return { code: 'HERO_NOT_FOUND', error: 'Hero not found.' };
    }

    const computerHero = chooseComputerHero(playerHero.id);
    if (!computerHero) {
      return { code: 'NO_OPPONENT', error: 'No available opponent.' };
    }

    // Claim p1 for the caller so getState(token) can report youAre in single player.
    seats.p1 = { 
      token: token ?? seats.p1.token, 
      isComputer: false, 
      hero: playerHero, 
      hp: playerHero.maxHp, 
      rolled: false, 
      rolls: { attackRoll: 0, defenseRoll: 0 }, 
      disconnected: seats.p1.disconnected 
    };
    seats.p2 = { 
      token: COMPUTER_TOKEN, 
      isComputer: true, 
      hero: computerHero, 
      hp: computerHero.maxHp, 
      rolled: false, 
      rolls: { attackRoll: 0, defenseRoll: 0 }, 
      disconnected: false 
    };
    if(runId){
      seats.p1.runId = runId
    }
    lastRound = null;
    phase = 'in_progress';
    
    seq += 1;

    return {
      playerHero,
      computerHero,
      playerHp: seats.p1.hp,
      computerHp: seats.p2.hp,
    };
  };

  const playRound = (token:string): PlayRoundResult => {
    if (!seats.p1.hero || !seats.p2.hero) {
      return {
        status: "error",
        error:{ code: 'BATTLE_NOT_STARTED', error: 'Battle has not started.' }
      };
    }

    if (seats.p1.hp === 0 || seats.p2.hp === 0) {
      return { 
        status: "error",
        error: {code: 'BATTLE_OVER', error: 'Battle is already over.'}
      };
    }

    let player:Seat | null;

    if(getMode() === "multi"){
      player = seatForToken(token)
      if(!player){
        return {
          status: "error",
          error: {
            code: "NOT_JOINED",
            error: "You are not in this lobby."
          }
        }
      }
      rollDices(player)
      const opponent: Seat = player === "p1"? "p2": "p1"
      if(!seats[opponent].rolled){
        return{
          status: "waiting",
          playerAttackRoll: seats[player].rolls.attackRoll,
          playerDefenseRoll: seats[player].rolls.defenseRoll
        }
      }
    }else{
      rollDices("p1")
      rollDices("p2")
    }

    const rolls = resolveRound();

    const outcome: MatchOutcome =
      seats.p2.hp === 0 && seats.p1.hp === 0
        ? 'draw'
        : seats.p2.hp === 0
        ? 'p1_win'
        : seats.p1.hp === 0
        ? 'p2_win'
        : 'ongoing';

    const damageLine =
      `${rolls.damageToP2} damage dealt to your opponent, ${rolls.damageToP1} damage dealt to you`;

    const message =
      outcome === 'p1_win'
        ? `You won the round! ${damageLine}`
        : outcome === 'p2_win'
        ? `You lost the round! ${damageLine}`
        : outcome === 'draw'
        ? `The round ended in a draw! ${damageLine}`
        : `Round continues. ${damageLine}`;

    return {
      status: "ok",
      playerHero: seats.p1.hero,
      computerHero: seats.p2.hero,
      playerAttackRoll: rolls.p1AttackRoll,
      computerAttackRoll: rolls.p2AttackRoll,
      playerDefenseRoll: rolls.p1DefenseRoll,
      computerDefenseRoll: rolls.p2DefenseRoll,
      damageToComputer: rolls.damageToP2,
      damageToPlayer: rolls.damageToP1,
      playerHp: seats.p1.hp,
      computerHp: seats.p2.hp,
      youAre: seatForToken(token),
      outcome,
      message,
    };
  };

  const resetBattle = (): void => {
    resetPlayer("p1")
    resetPlayer("p2")
    lastRound = null;
    phase = 'lobby';
    seq += 1;
  };

  const resetPlayer = (player: "p1"|"p2"): void => {
    seats[player].hero = null
    seats[player].hp = 0;
    seats[player].rolled = false;
    seats[player].rolls = {
      attackRoll: 0,
      defenseRoll: 0
    }
  }

  // ===== Multiplayer API (p1 and p2 are both humans) =====

  const joinSeat = (token: string, runId?: number): JoinSeatResult => {
    if (mode !== 'multi') {
      return { code: 'NOT_MULTIPLAYER', error: 'This match is not a multiplayer match.' };
    }
    // console.log(token)

    const existing = seatForToken(token);
    if (existing) {
      return { seat: existing, state: getState(token) };
    }

    const openSeat: Seat | null = !seats.p1.token ? 'p1' : !seats.p2.token ? 'p2' : null;
    if (!openSeat) {
      return { code: 'MATCH_FULL', error: 'This match is already full.' };
    }

    seats[openSeat].token = token;
    if (runId){
      seats[openSeat].runId = runId;
    }

    seq += 1;
    // console.log(seats.p1.token, seats.p2.token)
    return { seat: openSeat, state: getState(token) };
  };

  const selectHero = (token: string, heroId: number | string): SelectHeroResult => {
    if (mode !== 'multi') {
      return { code: 'NOT_MULTIPLAYER', error: 'This match is not a multiplayer match.' };
    }

    const seat = seatForToken(token);
    if (!seat) {
      return { code: 'NOT_JOINED', error: 'You have not joined this match.' };
    }

    if (phase !== 'lobby') {
      return { code: 'BATTLE_ALREADY_STARTED', error: 'The battle has already started.' };
    }

    const hero = getHeroById(heroId);
    if (!hero) {
      return { code: 'HERO_NOT_FOUND', error: 'Hero not found.' };
    }

    seats[seat].hero = hero;
    seats[seat].hp = hero.maxHp;

    // Once both humans have locked in a hero, the battle begins.
    if (bothHeroesChosen()) {
      phase = 'in_progress';
      lastRound = null;
    }

    seq += 1;

    return { seat, state: getState(token) };
  };

  const toPublicSeat = (seat: Seat): PublicSeat => {
    const s = seats[seat];
    const seatState:PublicSeat = {
      seat,
      occupied: Boolean(s.token),
      isComputer: s.isComputer,
      ready: Boolean(s.hero),
      rolled: s.rolled,
      hero: s.hero,
      hp: s.hp,
      maxHp: s.hero?.maxHp ?? 0,
      disconnected: s.disconnected
    };
    return seatState
  };

  function getState(token?: string | null, forfeit?: boolean): MatchState {
    const youAre = token ? seatForToken(token) : null;
    // console.log(token, seats.p2.token)
    const outcome = neutralOutcome(forfeit);
    // Your own committed dice for the current unresolved round (resolveRound clears `rolled`).
    const yourRolls = youAre && seats[youAre].rolled ? seats[youAre].rolls : null;

    let message: string;
    if (phase === 'lobby') {
      const waitingForOpponent = mode === 'multi' && !(seats.p1.token && seats.p2.token);
      message = waitingForOpponent
        ? 'Waiting for an opponent to join...'
        : 'Choose your hero.';
    } else if (phase === 'in_progress') {
      message = 'Battle in progress.';
    } else {
      switch (outcome) {
      case 'draw':
        message = 'The battle ended in a draw.';
        break;
      case 'p1_win':
        message = `${seats.p1.hero?.name ?? 'Player 1'} wins!`;
        break;
      case 'p2_win':
        message = `${seats.p2.hero?.name ?? 'Player 2'} wins!`;
        break;
      case 'p1_forfeit':
        message = `${seats.p1.hero?.name ?? 'Player 1'} forfeited. ${seats.p2.hero?.name ?? 'Player 2'} wins!`
        break;
      case 'p2_forfeit':
        message = `${seats.p2.hero?.name ?? 'Player 2'} forfeited. ${seats.p1.hero?.name ?? 'Player 1'} wins!`
        break;
      default:
        message = 'Combat continues!';
    }

    }

    return {
      seq,
      mode,
      phase,
      outcome,
      seats: { p1: toPublicSeat('p1'), p2: toPublicSeat('p2') },
      lastRound,
      youAre,
      yourRolls,
      message,
      resetRequest
    };
  }

  function getRunIds(){
    return{
      p1RunId: seats.p1.runId,
      p2RunId: seats.p2.runId
    }
  }

  function requestReset( token: string, answer?:boolean ): ResetResult{
    const youAre = seatForToken(token)
    if(youAre===null){
      return {code:"NOT_JOINED", error: "You are not part of the game."}
    }
    seq += 1;
    if (!resetRequest.requested){ //if fresh request, register the request and returns new state.
        resetRequest.requested = true
        resetRequest.requester = youAre
        resetRequest.declined = false
        return {status:'requested', state: getState(token)}
    }
    if ( resetRequest.requester && youAre !== resetRequest.requester ){
      //if an request already exists and is not from the current player, handle according to answer.
        if(answer){
          resetBattle()
          resetRequest.requested = false;
          resetRequest.requester = null;
          resetRequest.declined = false;
          return {status: 'success', state: getState(token)}
        }else{
          resetRequest.requested = false;
          resetRequest.requester = null;
          resetRequest.declined = true; //surfaced to the requester via state
          return {status: 'failed', state: getState(token)}
        }
      }else{ //repeated request from the same user
        resetRequest.requested = false;
        resetRequest.requester = null;
        return {status:'canceled', state: getState(token)}
    }
  }

  function forfeitMatch(token:string): MatchOutcome | EngineError {
    const youAre = seatForToken(token);
    if (youAre === null){
      return {
        code:"NOT_JOINED", 
        error: "You are not part of the game."
      }
    }else{
      seats[youAre].hp = 0;
      phase = 'finished';
      seq += 1;
      return `${youAre}_forfeit` as MatchOutcome
    }
  }
  
  function disconnect(token:string):boolean | EngineError{
    const youAre = seatForToken(token);
    if (youAre === null){
      return {
        code:"NOT_JOINED", 
        error: "You are not part of the game."
      }
    }
    else{
      if (seats[youAre].disconnected) return false
      seq += 1;
      seats[youAre].disconnected = true;
      return true
    }
  }

  function reconnect(token:string):boolean | EngineError{
    const youAre = seatForToken(token);
    if (youAre === null){
      return {
        code:"NOT_JOINED", 
        error: "You are not part of the game."
      }
    }
    else{
      if (!seats[youAre].disconnected) return false
      seq += 1;
      seats[youAre].disconnected = false;
      return true
    }
  }

  return {
    getMode,
    getHeroes,
    getHeroById,
    chooseComputerHero,
    startBattle,
    playRound,
    resetBattle,
    joinSeat,
    selectHero,
    getState,
    getRunIds,
    requestReset,
    forfeitMatch,
    disconnect,
    reconnect
  };
}
