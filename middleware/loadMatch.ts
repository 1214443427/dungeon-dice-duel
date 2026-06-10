import type { NextFunction, Request, Response } from "express"
import type { MatchState } from "../domain/diceGameEngine.js"
import { matchManager } from "../services/matchManager.js"

export function loadMatch(
    req: Request<{matchId: string}>,
    res: Response<MatchState | {message: string}>,
    next: NextFunction
    ){
    const { matchId } = req.params
    const engine = matchManager.getMatch(matchId)
    if(!engine){
        return res.status(404).json({
            message: "Can not find match associated with the match id."
        })
    }

    req.engine = engine 

    next()

}