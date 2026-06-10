import type { NextFunction, Request, Response } from "express";
import { matchManager } from "../services/matchManager.js";
import type { Engine, GameMode, JoinSeatResult, MatchState } from "../domain/diceGameEngine.js";
import type { SessionData } from "express-session";
import { wsManager } from "../services/wsManager.js";
import { createNewRuns } from "../db/runs.js";

/**
 * Identify the human occupying a seat across polling requests.
 * Prefer the logged-in user id; fall back to the session id for guests.
 */
export function playerToken(req: Request): string {
    return req.session.userId != null ? `user:${req.session.userId}` : `sid:${req.sessionID}`;
}

export function tokenToPlayerId(token: string): string | undefined {
    return token.split(":").pop()
}

export function createMatch(req: Request, res: Response) {
    try {
        // Accept ?mode=multi (query) or { mode } (body); default to single-player.
        const raw = (req.query.mode ?? req.body?.mode) as string | undefined;
        const mode: GameMode = raw === 'multi' ? 'multi' : 'single';
        const session = req.session

        const { matchId, inviteCode } = matchManager.createMatch(mode);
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
        res.status(201).json({
            message: "Match created successfully",
            matchId,
            // inviteCode is only meaningful for multiplayer, but harmless to always return.
            inviteCode,
            mode,
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "Failed to create match." });
    }
}

/**
 * STUB — multiplayer "join by invite code".
 *
 * Contract the frontend expects (public/index.js -> joinMatch):
 *   GET /api/match/join/:inviteCode
 *   200 -> { matchId, inviteCode, seat: 'p1' | 'p2' }
 *   404 -> { message }   (invite code not found)
 *   409 -> { message }   (match is full)
 *
 * Implementation outline for you to wire up:
 *   const matchId = matchManager.resolveInvite(inviteCode)
 *   if (!matchId) return res.status(404).json({ message: 'Invite code not found.' })
 *   const engine = matchManager.getMatch(matchId)
 *   const result = engine.joinSeat(playerToken(req))
 *   if ('error' in result) return res.status(409).json({ message: result.error })
 *   res.json({ matchId, inviteCode, seat: result.seat })
 */
export function joinMatch(req: Request<{ inviteCode: string }, unknown, {session: SessionData}>, res: Response) {
    const { inviteCode } = req.params;
    const { userId } = req.session

    try{
        const matchId = matchManager.resolveInvite(inviteCode)
        const game = matchManager.getMatch(matchId || "")
        if(!game || !matchId){
            return res.status(404).json({error: "game not found"})
        }else{
            if(!userId){
                return res.status(500).json({error: "Unexpected server error. Please clear browser cache."})
            }
            const result:JoinSeatResult = game.joinSeat(playerToken(req))
            if('error' in result){
                const status = result.code === "MATCH_FULL" ? 409 : 400
                return res.status(status).json({message : result.error})
            }else{
                // Per-token state so each client keeps its own `youAre` perspective.
                wsManager.broadcast(matchId, (token)=>game.getState(token))
                return res.json({matchId: matchId, inviteCode: inviteCode, seat: result.seat})
            }
        }
    } catch (error) {
        return res.status(500).json({message: error})
    }
}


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