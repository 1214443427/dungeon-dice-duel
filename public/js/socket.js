// WebSocket lifecycle. The server pushes a fresh MatchState on connect and on
// every match event, so connecting (or reconnecting) is also our resync.

import { game, applyState } from './store.js';

const RECONNECT_MS = 2000;
let ws = null;

export function connectSocket(matchId, token) {
  disconnectSocket();

  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const url = `${proto}://${location.host}/ws?matchId=${encodeURIComponent(matchId)}&token=${encodeURIComponent(token)}`;
  const socket = new WebSocket(url);
  ws = socket;

  socket.addEventListener('message', (event) => {
    applyState(JSON.parse(event.data));
  });

  socket.addEventListener('close', () => {
    // Only the current socket may reconnect; replaced/intentionally closed
    // sockets (ws no longer points at them) stay dead.
    if (socket !== ws) return;
    if (game.state?.phase === 'finished') return;
    setTimeout(() => {
      if (socket === ws) connectSocket(matchId, token);
    }, RECONNECT_MS);
  });
}

export function disconnectSocket() {
  if (ws) {
    const socket = ws;
    ws = null;
    socket.close();
  }
}
