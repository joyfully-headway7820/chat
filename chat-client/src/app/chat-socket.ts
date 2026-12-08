import { Injectable } from '@angular/core';
import { io, Socket } from 'socket.io-client';

export interface Message {
  id: string;
  roomId: string;
  authorId: string;
  username: string;
  text: string;
  createdAt: string;
}

export interface OnlineUser {
  id: string;
  username: string;
}

export interface TypingEvent {
  userId: string;
  username: string;
  typing: boolean;
}

export interface ChatSocketHandlers {
  onConnect: () => void;
  onConnectError: (error: Error) => void;
  onDisconnect: () => void;
  onHistory: (messages: Message[]) => void;
  onMessage: (message: Message) => void;
  onDeleted: (payload: { id: string; roomId: string }) => void;
  onOnline: (users: OnlineUser[]) => void;
  onTyping: (event: TypingEvent) => void;
  onError: (text: string) => void;
}

@Injectable({ providedIn: 'root' })
export class ChatSocket {
  private api = 'http://127.0.0.1:3000';
  private socket?: Socket;

  connect(token: string, handlers: ChatSocketHandlers) {
    this.disconnect();
    const socket = io(this.api, { auth: { token }, autoConnect: false });
    this.socket = socket;

    socket.on('connect', handlers.onConnect);
    socket.on('connect_error', handlers.onConnectError);
    socket.on('disconnect', handlers.onDisconnect);
    socket.on('chat:history', handlers.onHistory);
    socket.on('chat:message', handlers.onMessage);
    socket.on('chat:deleted', handlers.onDeleted);
    socket.on('room:online', handlers.onOnline);
    socket.on('chat:typing', handlers.onTyping);
    socket.on('chat:error', handlers.onError);
    socket.connect();
  }

  join(roomId: string) {
    this.socket?.emit('room:join', { roomId });
  }

  leave() {
    this.socket?.emit('room:leave');
  }

  send(text: string) {
    this.socket?.emit('chat:send', { text });
  }

  deleteMessage(messageId: string) {
    this.socket?.emit('chat:delete', { messageId });
  }

  setTyping(typing: boolean) {
    this.socket?.emit('chat:typing', { typing });
  }

  disconnect() {
    this.socket?.disconnect();
    this.socket = undefined;
  }

  get connected() {
    return Boolean(this.socket?.connected);
  }
}
