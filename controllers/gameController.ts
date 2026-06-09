import type { Request, Response } from "express";
import type { Engine, Hero, PlayRoundResult, StartBattleResult, MatchState, SelectHeroResult } from "../domain/diceGameEngine.js";
import type { SessionData } from "express-session";
import { createNewRuns, updateRun } from "../db/runs.js";
import type { MatchManager } from "../services/matchManager.js";
import { playerToken } from "./matchController.js";


export function createGameController(matches: MatchManager) {

    const getAllHeroes = (req: Request<{matchId: string}>, res: Response<{heroes: Hero[]} | {error:string}>) => {
        const {matchId} = req.params

        console.log(matchId, req.params)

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
        res: Response<StartBattleResult | {message: string} >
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

        if(heroId === null){
            return res.status(400).json({message: "Hero ID is required"})
        }
        try{
            const result = engine.startBattle(heroId)
            if ("error" in result){
                return res.status(500).json({message: result.error})
            }
            if(!session.runId && !session.isGuest){
                if(session.userId){
                    const result = createNewRuns(session.userId)
                    if(result.success){
                        session.runId = result.runId
                    }else{
                        return res.status(500).json({message: result.message})
                    }
                }
            }
            res.status(201).json(result)
        }catch(error){
            res.status(500).json({message: "Error starting battle."})
        }
    }

    const playRound = (
        req: Request<{matchId: string}, unknown, {session: SessionData}>,
        res: Response<PlayRoundResult | {message: string}>
    ) => {
        const {matchId} = req.params
        const engine = matches.getMatch(matchId)

        if(!engine){
            return res.status(404).json({
                message: "Can not find match associated with the match id."
            })
        }
        
        const result = engine.playRound(playerToken(req))
        if(result.status === "error"){
            return res.status(500).json({message: result.error.error})
        }
        const session = req.session
        if(session.runId && !session.isGuest && result.status === "ok"){
            if(result.outcome === "player_loss" || result.outcome === "draw"){
                updateRun(session.runId, false)
            }else if(result.outcome === "player_win"){
                updateRun(session.runId, true)
            }
        }
        res.json(result)
    }

    const resetRound = (
        req: Request<{matchId: string}>,
        res: Response<{message: string}>
    ) => {
        const {matchId} = req.params
        const engine = matches.getMatch(matchId)

        if(!engine){
            return res.status(404).json({
                message: "Can not find match associated with the match id."
            })
        }
        try{
            engine.resetBattle()
            res.json({message: "Battle reset."})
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
        const engine:Engine = req.engine
        const { heroId } = req.body
        try{
            const result: SelectHeroResult = engine.selectHero(playerToken(req), heroId)
            if("error" in result){
                const status = result.code === "HERO_NOT_FOUND" ? 404 : 400
                return res.status(status).json({ message: result.error })
            }else{
                return res.json(result.state)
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
        const engine:Engine = req.engine

        try{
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
        getMatchState
    }


}