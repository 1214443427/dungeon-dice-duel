import type { Request, Response } from "express";
import type { Engine, Hero, MatchState, SelectHeroResult } from "../domain/diceGameEngine.js";
import type { SessionData } from "express-session";
import { createNewRuns, updateRun } from "../db/runs.js";
import type { MatchManager } from "../services/matchManager.js";
import { playerToken } from "./matchController.js";
import { wsManager } from "../services/wsManager.js";

export function createGameController(matches: MatchManager) {

    const getAllHeroes = (req: Request<{matchId: string}>, res: Response<{heroes: Hero[]} | {error:string}>) => {
        const {matchId} = req.params

        // console.log(matchId, req.params)

        const engine = matches.getMatch(matchId)

        if(!engine){
            return res.status(404).json({
                error: "Can not find match associated with the match id."
            })
        }

        const allHeroes = engine.getHeroes()
        // console.log(allHeroes)
        if(allHeroes.length > 0){
            return res.json({heroes: allHeroes})
        }else{
            return res.status(404).json({error: "Can not find heroes"})
        }
    }

    const startBattle = (
        req: Request<{matchId: string}, unknown, {heroId: number, session: SessionData}>,
        res: Response<MatchState | {message: string} >
    ) => {
        const {matchId} = req.params
        const {heroId} = req.body
        const session = req.session
        const engine = matches.getMatch(matchId)

        if(!engine){
            return res.status(404).json({
                message: "Can not find match associated with the match id."
            })
        }

        if(heroId == null){
            return res.status(400).json({message: "Hero ID is required"})
        }
        try{
            const token = playerToken(req)
            let runId:number|undefined = session.runId;
            if((!session.runId||matchId!=session.runMatchId) && !session.isGuest && session.userId){
                const result = createNewRuns(session.userId)
                if(result.success){
                    runId = result.runId
                    session.runId = result.runId
                    session.runMatchId = matchId
                }else{
                    return res.status(500).json({message: result.message})
                }
            }
            const result = engine.startBattle(heroId, token, runId)
            if ("error" in result){
                const status = result.code === "HERO_NOT_FOUND" ? 404 : 409
                return res.status(status).json({message: result.error})
            }
            res.status(201).json(engine.getState(token))
        }catch(error){
            res.status(500).json({message: "Error starting battle."})
        }
    }

    const playRound = (
        req: Request<{matchId: string}, unknown, {session: SessionData}>,
        res: Response<MatchState | {message: string}>
    ) => {
        const {matchId} = req.params
        const engine = matches.getMatch(matchId)

        if(!engine){
            return res.status(404).json({
                message: "Can not find match associated with the match id."
            })
        }

        const token = playerToken(req)
        const result = engine.playRound(token)
        if(result.status === "error"){
            const status = result.error.code === "NOT_JOINED" ? 403 : 409
            return res.status(status).json({message: result.error.error})
        }
        if(result.status === "ok" && result.outcome !== 'ongoing' && result.outcome !== 'draw'){
            const {p1RunId, p2RunId} = engine.getRunIds()
            if(p1RunId){
                updateRun(p1RunId, result.outcome === 'p1_win')
            }if(p2RunId){
                updateRun(p2RunId, result.outcome === 'p2_win')
            }
            // }else if(result.outcome === "player_win"){
            //     updateRun(session.runId, true)
        }
        wsManager.broadcast(matchId, (wsToken)=>engine.getState(wsToken))
        // Both "ok" and "waiting" respond with the unified state; `yourRolls`
        // carries the caller's committed dice while the round is unresolved.
        res.json(engine.getState(token))
    }

    const resetRound = (
        req: Request<{matchId: string}, unknown, {answer: boolean}>,
        res: Response<{result:string, state:MatchState} | {message: string}>
    ) => {
        const {matchId} = req.params
        const engine = matches.getMatch(matchId)
        const {answer} = req.body

        if(!engine){
            return res.status(404).json({
                message: "Can not find match associated with the match id."
            })
        }        
        try{
            if(engine.getMode()==='single'){
                engine.resetBattle()
                res.json({
                    result: 'success',
                    state: engine.getState(playerToken(req))})
            }else{
                const result = engine.requestReset(playerToken(req), answer)
                if("error" in result){
                    res.status(400).json({message: result.error})
                }else{
                    res.json({
                        result: result.status,
                        state:engine.getState(playerToken(req))})
                    }
                }
            wsManager.broadcast(matchId, (token)=>engine.getState(token))
        }catch(error){
            res.status(500).json({message: "Error resetting battle."})
        }
    }
    /**
     * STUB — multiplayer hero selection.
     *
     * Contract the frontend expects (public/index.js -> selectHeroMulti):
     *   POST /api/matches/:matchId/select-hero   body: { heroId: number }
     *   200 -> MatchState   (engine.getState(token) after selecting)
     *   400/404/409 -> { message }
     *
     * Implementation outline:
     *   const engine = matches.getMatch(req.params.matchId)
     *   if (!engine) return res.status(404).json({ message: 'Match not found.' })
     *   const result = engine.selectHero(playerToken(req), req.body.heroId)
     *   if ('error' in result) return res.status(409).json({ message: result.error })
     *   res.json(result.state)
     */
    const selectHero = (
        req: Request<{matchId: string}, unknown, {heroId: number}>,
        res: Response<MatchState | {message: string}>
    ) => {
        const { matchId } = req.params
        const engine = req.engine
        const { heroId } = req.body
        try{
            if(!engine){
                return res.status(404).json({ message: "Game not found"})
            }
            const result: SelectHeroResult = engine.selectHero(playerToken(req), heroId)
            if("error" in result){
                const status = result.code === "HERO_NOT_FOUND" ? 404 : 400
                return res.status(status).json({ message: result.error })
            }else{
                wsManager.broadcast(matchId, (token)=>engine.getState(token))
                return res.json(result.state)
            }
        }catch(error){
            res.status(500).json({message: "Error selecting Hero"})
        }
        

    }

    const forfeitMatch = (
        req: Request<{matchId: string}>,
        res: Response<MatchState | {message: string}>
    ) => {
        const { matchId } = req.params
        const engine = req.engine
        try{
            if(!engine){
                return res.status(404).json({ message: "Game not found"})
            }
            const result = engine.forfeitMatch(playerToken(req)) 
            if(typeof(result)!=='string'){
                return res.status(409).json({ message: result.error })
            }else{
                const {p1RunId, p2RunId} = engine.getRunIds()
                if(p1RunId){
                    updateRun(p1RunId, result === 'p2_forfeit')
                }if(p2RunId){
                    updateRun(p2RunId, result === 'p2_forfeit')
                }
                wsManager.broadcast(matchId, (token)=>engine.getState(token, true))
                return res.json(engine.getState(playerToken(req), true))
            }
        }catch(error){
            res.status(500).json({message: "Error selecting Hero"})
        }
        
    }
    /**
     * STUB — multiplayer state polling.
     *
     * Contract the frontend expects (public/index.js -> fetchMatchState):
     *   GET /api/matches/:matchId/state
     *   200 -> MatchState   (engine.getState(token); `youAre` tells the caller their seat)
     *   404 -> { message }
     *
     * Implementation outline:
     *   const engine = matches.getMatch(req.params.matchId)
     *   if (!engine) return res.status(404).json({ message: 'Match not found.' })
     *   res.json(engine.getState(playerToken(req)))
     */
    const getMatchState = (
        req: Request,
        res: Response<MatchState | {message: string}>
    ) => {
        const engine = req.engine
        try{
            if(!engine){
                return res.status(404).json({ message: "Game not found"})
            }
            const result: MatchState = engine.getState(playerToken(req))
            return res.json(result)
        }catch (error) {
            console.error(error)
            return res.status(500).json({message: "Server error."})
        }
    }

    return {
        getAllHeroes,
        startBattle,
        playRound,
        resetRound,
        selectHero,
        getMatchState,
        forfeitMatch
    }


}