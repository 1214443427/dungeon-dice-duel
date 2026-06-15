import { getAllHeroes } from "../db/heroes.js"
import { createDiceGameEngine, type Engine, type GameMode } from "../domain/diceGameEngine.js"
import { nanoid } from 'nanoid'
import { wsManager } from "./wsManager.js"

function generateInviteCode(length = 6) {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    let code = ""

    for (let i = 0; i < length; i++) {
        const idx = Math.floor(Math.random() * chars.length)
        code += chars[idx]
    }

    return code
}

function createUniqueInviteCode(inviteMap: Map<string, string>) {
    let code: string

    do {
        code = generateInviteCode(6)
    } while (inviteMap.has(code))

    return code
}

export type CreatedMatch = {
    matchId: string   // internal id used by the game/battle routes
    inviteCode: string // short human-friendly code shared with the second player
    mode: GameMode
}

interface MatchRecord {
    engine: Engine,
    inviteCode: string,
    lastActive: number,
}


export class MatchManager {
    private matches = new Map<string, MatchRecord>()
    private inviteToMatch = new Map<string, string>()

    private readonly TTL_MS = 30 * 60 * 1000
    private readonly SWEEP_MS = 5 * 60 * 1000

    constructor(){
        const timer = setInterval(()=>this.sweep(), this.SWEEP_MS)
        timer.unref?.()
    }

    createMatch(mode: GameMode = 'single'): CreatedMatch {
        const matchId = nanoid();
        const inviteCode = createUniqueInviteCode(this.inviteToMatch)
        const matchObj = {
            engine: createDiceGameEngine(getAllHeroes(), mode),
            inviteCode: inviteCode,
            lastActive: Date.now(),
        }
        this.matches.set(matchId, matchObj)
        this.inviteToMatch.set(inviteCode, matchId)
        return { matchId, inviteCode, mode }
    }

    getMatch(matchId: string) {
        const match = this.matches.get(matchId)
        if(match){
            match.lastActive = Date.now()
        }
        return match?.engine
    }

    getInviteCode(matchId: string): string | undefined {
        return this.matches.get(matchId)?.inviteCode
    }

    deleteMatch(matchId: string) {
        const match = this.matches.get(matchId)
        if(match){
            this.inviteToMatch.delete(match.inviteCode);
            wsManager.closeMatch(matchId)
        }
        this.matches.delete(matchId)
    }

    /** Resolve a human-friendly invite code to its internal match id. */
    resolveInvite(inviteCode: string): string | undefined {
        return this.inviteToMatch.get(inviteCode)
    }

    getMatchByInvite(inviteCode: string) {
        const matchId = this.inviteToMatch.get(inviteCode)
        return this.matches.get(matchId || "")
    }

    private sweep(){
        const now = Date.now()
        for (const [matchId, matchRecord] of this.matches){
            if(now - matchRecord.lastActive > this.TTL_MS){
                this.deleteMatch(matchId)
            }
        }
    }

}

export const matchManager = new MatchManager()
