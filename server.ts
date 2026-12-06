import "dotenv/config"; // must be first: sessionParser reads process.env at module load
import express from "express";
import { gameRouter } from "./routes/diceGameRoutes.js";
import session from "express-session";
import { authRouter } from "./routes/authRoute.js";
import { meRouter } from "./routes/meRoute.js";
import { matchRouter } from "./routes/matchRoute.js";
import { createServer } from "http";
import { setupWebSocketServer } from "./services/wsManager.js";
import { sessionParser } from "./middleware/sessionParser.js";
import { initDatabase } from "./initDatabase.js";

declare module "express-session" {
  interface SessionData {
    userId: number;
    isGuest: boolean;
    runId: number;
    runMatchId: string;
  }
}

const PORT = Number(process.env.PORT) || 3000;
export const app = express();
// Hosts (Render/Railway/Fly/etc.) terminate TLS at a proxy and forward over http.
// Trust the first proxy hop so `secure` cookies are set and req.protocol is correct.
app.set("trust proxy", 1);
app.use(express.json());

// Map CloudFront's own protocol header to the one Express reads.
app.use((req, _res, next) => {
  const proto = req.headers["cloudfront-forwarded-proto"];
  if (proto) req.headers["x-forwarded-proto"] = proto;
  next();
});

app.use(sessionParser);

app.use(express.static("public"));

app.use("/api/auth", authRouter);
app.use("/api/match", matchRouter);
app.use("/api/matches", gameRouter);
app.use("/api/auth/me", meRouter);

// app.listen(PORT, ()=>{
//     console.log("listening on port: ", PORT)
// })

// Create the schema + seed heroes if missing. Idempotent (IF NOT EXISTS /
// INSERT OR IGNORE), so it's safe to run on every boot — incl. fresh deploys.
initDatabase();

const httpServer = createServer(app);
setupWebSocketServer(httpServer);
httpServer.listen(PORT, () => console.log("listening on port: ", PORT));
