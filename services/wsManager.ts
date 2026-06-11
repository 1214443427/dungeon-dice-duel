import { WebSocket, WebSocketServer } from "ws";
import type { MatchState } from "../domain/diceGameEngine.js";
import type { IncomingMessage } from "node:http";
import type { Server } from 'http'
import { matchManager } from "./matchManager.js";

const BASE_URL = import.meta.url

type Client = { ws: WebSocket; token: string }

class WsManager {
    private matchClients = new Map<string, Set<Client>>()

    subscribe(matchId: string, token: string, ws: WebSocket){
        if(!this.matchClients.has(matchId)){
            this.matchClients.set(matchId, new Set())
        }
        this.matchClients.get(matchId)!.add({ws, token})
        ws.on('close', ()=>this.unsubscribe(matchId, ws))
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
        console.log("broadcasting")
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
    const wss = new WebSocketServer( { server: httpServer, path: '/ws' })
    wss.on('connection', (ws, req: IncomingMessage) => {
        const url = new URL(req.url!, `http://localhost:3000`)
        const matchId = url.searchParams.get('matchId')
        const token = url.searchParams.get('token')

        if(!matchId || !token){
            ws.close(1008, 'matchId and token required')
            return
        }

        wsManager.subscribe(matchId, token, ws)
        const engine = matchManager.getMatch(matchId)
        if(engine){
            ws.send(JSON.stringify(engine.getState(token)))
        }
    })
}