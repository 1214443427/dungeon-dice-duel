import { getAllHeroes } from "../db/heroes.js"
import { createDiceGameEngine, type Engine, type GameMode } from "../domain/diceGameEngine.js"
import { nanoid } from 'nanoid'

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

export class MatchManager {
    private matches = new Map<string, Engine>()
    private inviteToMatch = new Map<string, string>()

    createMatch(mode: GameMode = 'single'): CreatedMatch {
        const matchId = nanoid();
        const inviteCode = createUniqueInviteCode(this.inviteToMatch)
        this.matches.set(matchId, createDiceGameEngine(getAllHeroes(), mode))
        this.inviteToMatch.set(inviteCode, matchId)
        return { matchId, inviteCode, mode }
    }

    getMatch(matchId: string) {
        return this.matches.get(matchId)
    }

    deleteMatch(matchId: string) {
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
}

export const matchManager = new MatchManager()
