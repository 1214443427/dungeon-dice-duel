import type { Engine } from "./domain/diceGameEngine.js"

declare global {
    namespace Express {
        interface Request {
            engine?: DiceGameEngine
        }
    }
}