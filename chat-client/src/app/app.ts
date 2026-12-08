import { Component, inject, signal, OnDestroy } from '@angular/core';
import { AuthApi, Room } from './auth-api';
import { ChatSocket, Message, OnlineUser } from './chat-socket';

@Component({
  selector: 'app-root',
  standalone: true,
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnDestroy {
  private authApi = inject(AuthApi);
  private chatSocket = inject(ChatSocket);

  private token = '';
  private typingTimer?: ReturnType<typeof setTimeout>;

  username = signal('');
  role = signal<'user' | 'admin' | ''>('');
  rooms = signal<Room[]>([]);
  activeRoom = signal<Room | null>(null);
  messages = signal<Message[]>([]);
  online = signal<OnlineUser[]>([]);
  typingUsers = signal<string[]>([]);
  connected = signal(false);
  status = signal('');
  busy = signal(false);

  register(username: string, password: string) {
    this.busy.set(true);
    this.authApi.register(username, password).subscribe({
      next: () => {
        this.status.set('Регистрация успешна. Выполните вход.');
        this.busy.set(false);
      },
      error: (e) => {
        this.status.set(e.error?.error ?? 'Ошибка регистрации');
        this.busy.set(false);
      },
    });
  }

  login(username: string, password: string) {
    this.busy.set(true);
    this.authApi.login(username, password).subscribe({
      next: (data) => {
        this.token = data.token;
        this.username.set(data.username);
        this.role.set(data.role);
        this.busy.set(false);
        this.connectSocket();
        this.loadRooms();
      },
      error: (e) => {
        this.status.set(e.error?.error ?? 'Ошибка входа');
        this.busy.set(false);
      },
    });
  }

  private connectSocket() {
    this.chatSocket.connect(this.token, {
      onConnect: () => {
        this.connected.set(true);
        this.status.set('Подключено');
      },
      onConnectError: (error) => {
        this.connected.set(false);
        this.status.set(error.message);
      },
      onDisconnect: () => {
        this.connected.set(false);
        this.status.set('Нет соединения. При необходимости войдите снова.');
      },
      onHistory: (list) => this.messages.set(list),
      onMessage: (message) => {
        if (this.activeRoom()?.id === message.roomId)
          this.messages.update((list) => [...list, message]);
      },
      onDeleted: ({ id, roomId }) => {
        if (this.activeRoom()?.id === roomId)
          this.messages.update((list) => list.filter((m) => m.id !== id));
      },
      onOnline: (users) => this.online.set(users),
      onTyping: ({ username, typing }) => {
        if (username === this.username()) return;
        this.typingUsers.update((list) => {
          const without = list.filter((name) => name !== username);
          return typing ? [...without, username] : without;
        });
      },
      onError: (text) => this.status.set(text),
    });
  }

  private loadRooms() {
    this.authApi.rooms(this.token).subscribe({
      next: (rooms) => this.rooms.set(rooms),
      error: (e) => this.status.set(e.error?.error ?? 'Не удалось загрузить комнаты'),
    });
  }

  enterRoom(room: Room) {
    this.activeRoom.set(room);
    this.messages.set([]);
    this.online.set([]);
    this.typingUsers.set([]);
    this.chatSocket.join(room.id);
    this.status.set(`Комната: ${room.name}`);
  }

  send(text: string) {
    if (!this.connected() || !this.activeRoom() || !text.trim()) return;
    this.chatSocket.send(text);
    this.chatSocket.setTyping(false);
    this.clearTypingTimer();
  }

  deleteMessage(message: Message) {
    const mine = message.username === this.username();
    if (!mine && this.role() !== 'admin') return;
    this.chatSocket.deleteMessage(message.id);
  }

  onDraftInput(value: string) {
    if (!this.activeRoom() || !this.connected()) return;
    this.chatSocket.setTyping(Boolean(value.trim()));
    this.clearTypingTimer();
    this.typingTimer = setTimeout(() => this.chatSocket.setTyping(false), 1500);
  }

  canDelete(message: Message) {
    return message.username === this.username() || this.role() === 'admin';
  }

  onlineNames() {
    return this.online()
      .map(({ username }) => username)
      .join(', ');
  }

  formatTime(iso: string) {
    return new Date(iso).toLocaleString();
  }

  logout() {
    this.clearTypingTimer();
    this.chatSocket.disconnect();
    this.token = '';
    this.username.set('');
    this.role.set('');
    this.rooms.set([]);
    this.activeRoom.set(null);
    this.messages.set([]);
    this.online.set([]);
    this.typingUsers.set([]);
    this.connected.set(false);
    this.status.set('Вы вышли');
  }

  private clearTypingTimer() {
    if (this.typingTimer) clearTimeout(this.typingTimer);
    this.typingTimer = undefined;
  }

  ngOnDestroy() {
    this.clearTypingTimer();
    this.chatSocket.disconnect();
  }
}
