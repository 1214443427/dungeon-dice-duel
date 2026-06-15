import type { NextFunction, Request, Response } from "express";
import { matchManager } from "../services/matchManager.js";
import type { Engine, GameMode, JoinSeatResult, MatchState } from "../domain/diceGameEngine.js";
import type { SessionData } from "express-session";
import { wsManager } from "../services/wsManager.js";
import { createNewRuns } from "../db/runs.js";
import { mintGuestToken } from "./meController.js";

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
        const { matchId, inviteCode } = matchManager.createMatch(mode);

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
    const session = req.session

    try{
        const matchId = matchManager.resolveInvite(inviteCode)
        const game = matchManager.getMatch(matchId || "")
        if(!game || !matchId){
            return res.status(404).json({error: "game not found"})
        }else{
            if(!session.userId){
                mintGuestToken(req)
            }
            let runId:number|undefined = session.runId;
            if((!session.runId || session.runMatchId!=matchId) && !session.isGuest){
                const result = createNewRuns(session.userId!)
                if(result.success){
                    runId = result.runId
                    session.runId = result.runId
                    // session.runMatchId = matchId #moved to line 82
                }else{
                    return res.status(500).json({message: result.message})
                }
            }
            session.runMatchId = matchId
            const result:JoinSeatResult = game.joinSeat(playerToken(req), runId)
            if('error' in result){
                const status = result.code === "MATCH_FULL" ? 409 : 400
                return res.status(status).json({message : result.error})
            }else{
                wsManager.broadcast(matchId, (token)=>game.getState(token))
                return res.json({matchId: matchId, inviteCode: inviteCode, seat: result.seat})
            }
        }
    } catch (error) {
        return res.status(500).json({message: "Internal server error."})
    }
}

export function findActiveMatch(req: Request<{}, unknown, {session: SessionData}>, res: Response<{
    activeGameFound: boolean,
    message: string,
    matchId?: string,
    phase?: string,
    inviteCode?: string,
    } | {
    message:string
}
>){
    const session = req.session
    try{
        const engine = matchManager.getMatch(session.runMatchId || "")
        if(!engine || engine.getMode()!=="multi"){
            return res.json(
                {
                    "activeGameFound": false,
                    "message": "No active match. The match might no longer be active."
                }
            )
        }
        const state = engine.getState(playerToken(req))
        if(state.phase === 'finished'){
            return res.json(
                {
                    "activeGameFound": false,
                    "message": "The match is already finished."
                }
            )
        }
        if(state.youAre == null){
            return res.json(
                {
                    "activeGameFound": false,
                    "message": "You are not part of the match."
                }
            )
        }
        return res.json(
            {
                "activeGameFound": true,
                "message": "Match found. Reconnecting...",
                "matchId": session.runMatchId,
                "phase": state.phase,
                "inviteCode": matchManager.getInviteCode(session.runMatchId!)
            }
        )

    }catch(error){
        res.status(500).json({"message": "internal server error."})
    }
}

