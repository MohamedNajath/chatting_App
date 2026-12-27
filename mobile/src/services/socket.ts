import { io, Socket } from 'socket.io-client';
import { normalizeServerUrl } from '../config';

type SocketListener = (socket: Socket | null) => void;

class SocketManager {
  private socket: Socket | null = null;
  private currentUrl = '';
  private currentToken = '';
  private listeners = new Set<SocketListener>();

  onSocketChange(listener: SocketListener): () => void {
    this.listeners.add(listener);
    listener(this.socket);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((fn) => fn(this.socket));
  }

  connect(serverUrl: string, token: string): Socket {
    const normalized = normalizeServerUrl(serverUrl);
    if (this.socket && this.currentUrl === normalized && this.currentToken === token) {
      if (!this.socket.connected) {
        this.socket.connect();
      }
      return this.socket;
    }

    this.disconnect();
    this.currentUrl = normalized;
    this.currentToken = token;

    this.socket = io(normalized, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 12000,
    });

    this.notify();
    return this.socket;
  }

  getSocket(): Socket | null {
    return this.socket;
  }

  disconnect() {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
      this.notify();
    }
    this.currentUrl = '';
    this.currentToken = '';
  }
}

export const socketManager = new SocketManager();
