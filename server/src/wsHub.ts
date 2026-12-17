import type { Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { WsEvent } from './types';

export interface WsHub {
  attach(server: Server): void;
  broadcast(type: WsEvent['type'], payload: unknown): void;
  close(): void;
}

export function createWsHub(): WsHub {
  let wss: WebSocketServer | null = null;

  return {
    attach(server) {
      wss = new WebSocketServer({ noServer: true });
      server.on('upgrade', (req, socket, head) => {
        if (req.url === '/ws' && wss) {
          wss.handleUpgrade(req, socket, head, (ws) => {
            wss?.emit('connection', ws, req);
          });
        }
      });
    },
    broadcast(type, payload) {
      if (!wss) return;
      const msg = JSON.stringify({
        type,
        payload,
        timestamp: new Date().toISOString()
      } satisfies WsEvent);
      for (const client of wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(msg);
        }
      }
    },
    close() {
      if (!wss) return;
      for (const client of wss.clients) client.terminate();
      wss.close();
    }
  };
}
