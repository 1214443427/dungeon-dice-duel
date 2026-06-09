import { createDiceGameEngine } from '../domain/diceGameEngine.js'
import { heroes } from '../data/heroes.js'
import express from 'express';
import { createGameController } from '../controllers/gameController.js';
import { matchManager } from '../services/matchManager.js';
import { loadMatch } from '../controllers/matchController.js';

const {getAllHeroes, startBattle, playRound, resetRound, selectHero, getMatchState} = createGameController(matchManager)


export const gameRouter = express.Router({ mergeParams: true })


gameRouter.get("/:matchId/heroes", getAllHeroes)
gameRouter.post("/:matchId/battle/start", startBattle)
gameRouter.post("/:matchId/battle/round", playRound)
gameRouter.post("/:matchId/battle/reset", resetRound)

// Multiplayer (stubbed contracts — see gameController.selectHero / getMatchState)
gameRouter.post("/:matchId/select-hero", loadMatch, selectHero)
gameRouter.get("/:matchId/state", loadMatch, getMatchState)

