// WebSocket lifecycle. The server pushes a fresh MatchState on connect and on
// every match event, so connecting (or reconnecting) is also our resync.

import { showMatchClosedModal } from './render.js';
import { game, applyState } from './store.js';

const RECONNECT_MS = 2000;
let ws = null;

export function connectSocket(matchId, token) {
  disconnectSocket();

  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const url = `${proto}://${location.host}/ws?matchId=${encodeURIComponent(matchId)}`;
  const socket = new WebSocket(url);
  ws = socket;

  socket.addEventListener('message', (event) => {
    applyState(JSON.parse(event.data));
  });

  socket.addEventListener('close', (event) => {
    // Only the current socket may reconnect; replaced/intentionally closed
    // sockets (ws no longer points at them) stay dead.
    if (socket !== ws) return;
    if (game.state?.phase === 'finished') return;
    if (event.code === 1008) {
      if(event.reason === 'match not found'){
        showMatchClosedModal("The dungeon run does not exist on the server. It might have been removed due to inactivity.")
      }else if(event.reason === 'not a participant'){
        showMatchClosedModal("You are not a participant of the dungeon run.")
      }else{
        showMatchClosedModal("We have run into an issue with the server. Please try refreshing.")
      }
      return
    }
    if (event.code === 1000) {
      showMatchClosedModal("The dungeon run has been closed due to inactivity.")
      return;
    }
    setTimeout(() => {
      if (socket === ws) connectSocket(matchId, token);
    }, RECONNECT_MS);
  });

  socket.addEventListener('error', (event)=>{
    console.log(event)
  })

}

export function disconnectSocket() {
  if (ws) {
    const socket = ws;
    ws = null;
    socket.close();
  }
}
