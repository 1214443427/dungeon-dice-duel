import { WebSocket, WebSocketServer } from "ws";
import type { MatchState } from "../domain/diceGameEngine.js";
import type { IncomingMessage } from "node:http";
import type { Server } from 'http'
import { matchManager } from "./matchManager.js";
import { sessionParser } from "../middleware/sessionParser.js";
import { playerToken } from "../controllers/matchController.js";

const BASE_URL = import.meta.url

type Client = { ws: WebSocket; token: string }

class WsManager {
    private matchClients = new Map<string, Set<Client>>()

    subscribe(matchId: string, token: string, ws: WebSocket){
        if(!this.matchClients.has(matchId)){
            this.matchClients.set(matchId, new Set())
        }
        this.matchClients.get(matchId)!.add({ws, token})
        ws.on('close', ()=>{
            this.unsubscribe(matchId, ws)
            //set up a leave state in the game engine.
            // console.log('on close')
            const engine = matchManager.getMatch(matchId);
            if(engine){
                const stillConnected = [...(this.matchClients.get(matchId) ?? [])]
                    .some(c => c.token === token)
                if (stillConnected) return
                engine.disconnect(token)
                this.broadcast(matchId, (t) => engine.getState(t))
            }
        })
    }

    unsubscribe(matchId:string, ws:WebSocket){
        const clients = this.matchClients.get(matchId)
        if(clients){
            for (const client of clients){
                if(client.ws === ws){
                    clients.delete(client)
                    break;
                }
            }
            if (clients.size === 0) this.matchClients.delete(matchId)
        }
    }

    broadcast(matchId: string, getStateForToken: (token:string) => MatchState) {
        // console.log("broadcasting")
        const clients = this.matchClients.get(matchId)
        if(!clients) return
        for (const client of clients){
            if(client.ws.readyState === WebSocket.OPEN){
                client.ws.send(JSON.stringify(getStateForToken(client.token)))
            }
        }
    }

    closeMatch(matchId: string):void{
        const clients = this.matchClients.get(matchId)
        if(clients){
            for (const client of clients){
                client.ws.close(1000, 'match ended')
                clients.delete(client)
            }
            this.matchClients.delete(matchId)
        }
    }

}

export const wsManager = new WsManager()

export function setupWebSocketServer(httpServer: Server){
    const wss = new WebSocketServer({ noServer: true })

    httpServer.on('upgrade', (req, socket, head)=>{
        const url = new URL(req.url!, `http://${req.headers.host}`)
        if(url.pathname !== '/ws') { socket.destroy(); return}

        const allowed = new Set(
            (process.env.APP_ORIGIN ?? 'http://localhost:3000').split(',').map(s => s.trim())
        );
        if (!allowed.has(req.headers.origin ?? '')) {
            socket.write('HTTP/1.1 403 Forbidden\r\n\r\n')
            socket.destroy();
            return;
        }

        sessionParser(req as any, {} as any, ()=>{
            const session = (req as any).session
            // console.log(session)
            if(!session || (session.userId == null && !session.isGuest)){
                socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
                socket.destroy();
                return
            }
            wss.handleUpgrade(req, socket, head, (ws)=>{
                wss.emit('connection', ws, req)
            })
        })

    })

    wss.on('connection', (ws, req: IncomingMessage) => {
        const url = new URL(req.url!, `http://${req.headers.host}`)
        const matchId = url.searchParams.get('matchId')
        const token = playerToken(req as any)
        // console.log(token)
        const engine = matchManager.getMatch(matchId ?? '')
        if(!matchId || !engine){
            ws.close(1008, 'match not found')
            return
        }

        if (engine.getState(token).youAre == null) { ws.close(1008, 'not a participant'); return }

        wsManager.subscribe(matchId, token, ws)
        if(engine){
            let currentState = engine.getState(token)
            if (currentState.seats.p1.disconnected || currentState.seats.p2.disconnected){
                engine.reconnect(token)
                currentState = engine.getState(token)
            }
            wsManager.broadcast(matchId, (token) => engine.getState(token))
        }
    })

}