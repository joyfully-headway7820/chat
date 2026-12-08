import { randomUUID } from 'node:crypto';
import {
  findRoomById,
  listRecentMessages,
  createMessage,
  findMessageById,
  deleteMessage,
} from './store.js';
import { verifyToken } from './auth.js';
import { canAccessRoom } from './rooms.js';

function onlineInRoom(io, roomId) {
  const sockets = io.sockets.adapter.rooms.get(roomId);
  if (!sockets) return [];
  const seen = new Map();
  for (const socketId of sockets) {
    const socket = io.sockets.sockets.get(socketId);
    if (!socket?.data?.id) continue;
    seen.set(socket.data.id, {
      id: socket.data.id,
      username: socket.data.username,
    });
  }
  return [...seen.values()];
}

function emitOnline(io, roomId) {
  io.to(roomId).emit('room:online', onlineInRoom(io, roomId));
}

function leaveCurrentRoom(io, socket) {
  const roomId = socket.data.roomId;
  if (!roomId) return;
  socket.to(roomId).emit('chat:typing', {
    userId: socket.data.id,
    username: socket.data.username,
    typing: false,
  });
  socket.leave(roomId);
  socket.data.roomId = undefined;
  emitOnline(io, roomId);
}

export function registerChat(io) {
  io.use(async (socket, next) => {
    try {
      const { user, exp } = await verifyToken(socket.handshake.auth.token);
      socket.data.id = user.id;
      socket.data.username = user.username;
      socket.data.role = user.role;
      socket.data.exp = exp;
      next();
    } catch {
      next(new Error('Требуется авторизация'));
    }
  });

  io.on('connection', (socket) => {
    const timer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, socket.data.exp * 1000 - Date.now()),
    );

    socket.on('room:join', async (payload) => {
      try {
        if (Date.now() >= socket.data.exp * 1000) {
          socket.disconnect(true);
          return;
        }
        const roomId = payload?.roomId;
        if (typeof roomId !== 'string') {
          socket.emit('chat:error', 'Неверная комната');
          return;
        }
        const room = await findRoomById(roomId);
        if (!room || !canAccessRoom(socket.data, room)) {
          socket.emit('chat:error', 'Нет доступа к комнате');
          return;
        }

        leaveCurrentRoom(io, socket);
        socket.join(roomId);
        socket.data.roomId = roomId;

        const history = await listRecentMessages(roomId, 20);
        socket.emit('chat:history', history);
        emitOnline(io, roomId);
      } catch (error) {
        console.error(error);
        socket.emit('chat:error', 'Ошибка входа в комнату');
      }
    });

    socket.on('room:leave', () => {
      leaveCurrentRoom(io, socket);
    });

    socket.on('chat:send', async (payload) => {
      try {
        if (Date.now() >= socket.data.exp * 1000) {
          socket.disconnect(true);
          return;
        }
        const roomId = socket.data.roomId;
        if (!roomId) {
          socket.emit('chat:error', 'Сначала войдите в комнату');
          return;
        }
        const room = await findRoomById(roomId);
        if (!room || !canAccessRoom(socket.data, room)) {
          socket.emit('chat:error', 'Нет доступа к комнате');
          return;
        }
        const text = typeof payload === 'string' ? payload : payload?.text;
        if (typeof text !== 'string' || !text.trim() || text.length > 500) {
          socket.emit('chat:error', 'Сообщение должно содержать 1–500 символов');
          return;
        }

        const message = await createMessage({
          id: randomUUID(),
          roomId,
          authorId: socket.data.id,
          username: socket.data.username,
          text: text.trim(),
          createdAt: new Date().toISOString(),
        });
        io.to(roomId).emit('chat:message', message);
        socket.to(roomId).emit('chat:typing', {
          userId: socket.data.id,
          username: socket.data.username,
          typing: false,
        });
      } catch (error) {
        console.error(error);
        socket.emit('chat:error', 'Ошибка отправки сообщения');
      }
    });

    socket.on('chat:delete', async (payload) => {
      try {
        if (Date.now() >= socket.data.exp * 1000) {
          socket.disconnect(true);
          return;
        }
        const roomId = socket.data.roomId;
        const messageId = payload?.messageId;
        if (!roomId || typeof messageId !== 'string') {
          socket.emit('chat:error', 'Нельзя удалить сообщение');
          return;
        }
        const message = await findMessageById(messageId);
        if (!message) {
          socket.emit('chat:error', 'Сообщение не найдено');
          return;
        }
        if (message.roomId !== roomId) {
          socket.emit('chat:error', 'Сообщение из другой комнаты');
          return;
        }
        const isAuthor = message.authorId === socket.data.id;
        const isAdmin = socket.data.role === 'admin';
        if (!isAuthor && !isAdmin) {
          socket.emit('chat:error', 'Нельзя удалить чужое сообщение');
          return;
        }
        await deleteMessage(messageId);
        io.to(roomId).emit('chat:deleted', { id: messageId, roomId });
      } catch (error) {
        console.error(error);
        socket.emit('chat:error', 'Ошибка удаления сообщения');
      }
    });

    socket.on('chat:typing', (payload) => {
      const roomId = socket.data.roomId;
      if (!roomId) return;
      const typing = Boolean(payload?.typing);
      socket.to(roomId).emit('chat:typing', {
        userId: socket.data.id,
        username: socket.data.username,
        typing,
      });
    });

    socket.on('disconnect', () => {
      clearTimeout(timer);
      leaveCurrentRoom(io, socket);
    });
  });
}
