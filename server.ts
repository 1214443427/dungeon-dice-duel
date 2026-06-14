import express from 'express'
import { gameRouter } from './routes/diceGameRoutes.js'
import session from 'express-session'
import { authRouter } from './routes/authRoute.js';
import { meRouter } from './routes/meRoute.js';
import { matchRouter } from './routes/matchRoute.js';
import { createServer } from 'http'
import { setupWebSocketServer } from './services/wsManager.js'
import { sessionParser } from './middleware/sessionParser.js';


declare module 'express-session' {
  interface SessionData {
    userId: number;
    isGuest: boolean;
    runId: number;
    runMatchId: string;
  }
}

const PORT = 3000
export const app = express()
app.use(express.json())
app.use(sessionParser)

app.use(express.static("public"))

app.use("/api/auth", authRouter)
app.use("/api/match", matchRouter)
app.use("/api/matches", gameRouter)
app.use("/api/auth/me", meRouter)

// app.listen(PORT, ()=>{
//     console.log("listening on port: ", PORT)
// })

const httpServer = createServer(app)
setupWebSocketServer(httpServer)
httpServer.listen(PORT, () => console.log("listening on port: ", PORT))
