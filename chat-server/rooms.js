import { randomUUID } from 'node:crypto';
import {
  getRooms,
  saveRooms,
  getMessages,
  saveMessages,
  getUsers,
} from './store.js';
import { requireAuth, requireAdmin } from './auth.js';

export function canAccessRoom(user, room) {
  if (!room) return false;
  if (user.role === 'admin') return true;
  if (room.access === 'public') return true;
  return room.memberIds.includes(user.id);
}

export function publicRoom(room) {
  return {
    id: room.id,
    name: room.name,
    description: room.description,
    access: room.access,
    memberIds: room.access === 'private' ? room.memberIds : [],
  };
}

export function registerRoomRoutes(app) {
  app.get('/rooms', requireAuth, (req, res) => {
    const list = getRooms()
      .filter((room) => canAccessRoom(req.user, room))
      .map(publicRoom);
    res.json(list);
  });

  app.post('/rooms', requireAuth, requireAdmin, (req, res) => {
    const { name, description, access } = req.body ?? {};
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.trim().length > 60 ||
      typeof description !== 'string' ||
      description.length > 200 ||
      (access !== 'public' && access !== 'private')
    )
      return res.status(400).json({ error: 'Неверные данные комнаты' });

    const room = {
      id: randomUUID(),
      name: name.trim(),
      description: description.trim(),
      access,
      memberIds: [],
    };
    getRooms().push(room);
    saveRooms();
    res.status(201).json(publicRoom(room));
  });

  app.delete('/rooms/:id', requireAuth, requireAdmin, (req, res) => {
    const rooms = getRooms();
    const index = rooms.findIndex((r) => r.id === req.params.id);
    if (index === -1)
      return res.status(404).json({ error: 'Комната не найдена' });

    const [removed] = rooms.splice(index, 1);
    saveRooms();

    const messages = getMessages();
    const kept = messages.filter((m) => m.roomId !== removed.id);
    messages.length = 0;
    messages.push(...kept);
    saveMessages();

    res.json({ ok: true, id: removed.id });
  });

  app.put('/rooms/:id/members', requireAuth, requireAdmin, (req, res) => {
    const room = getRooms().find((r) => r.id === req.params.id);
    if (!room) return res.status(404).json({ error: 'Комната не найдена' });
    if (room.access !== 'private')
      return res.status(400).json({ error: 'Участники только у закрытых комнат' });

    const { memberIds } = req.body ?? {};
    if (!Array.isArray(memberIds) || memberIds.some((id) => typeof id !== 'string'))
      return res.status(400).json({ error: 'Неверный список участников' });

    const users = getUsers();
    const unique = [...new Set(memberIds)];
    if (unique.some((id) => !users.some((u) => u.id === id)))
      return res.status(400).json({ error: 'Неизвестный пользователь' });

    room.memberIds = unique;
    saveRooms();
    res.json(publicRoom(room));
  });
}
