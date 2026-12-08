import { randomUUID } from 'node:crypto';
import {
  listRooms,
  findRoomById,
  createRoom,
  deleteRoom,
  setRoomMembers,
  userIdsExist,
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
  app.get('/rooms', requireAuth, async (req, res) => {
    try {
      const rooms = await listRooms();
      res.json(rooms.filter((room) => canAccessRoom(req.user, room)).map(publicRoom));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Ошибка сервера' });
    }
  });

  app.post('/rooms', requireAuth, requireAdmin, async (req, res) => {
    try {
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

      const room = await createRoom({
        id: randomUUID(),
        name: name.trim(),
        description: description.trim(),
        access,
      });
      res.status(201).json(publicRoom(room));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Ошибка сервера' });
    }
  });

  app.delete('/rooms/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      const removed = await deleteRoom(req.params.id);
      if (!removed) return res.status(404).json({ error: 'Комната не найдена' });
      res.json({ ok: true, id: req.params.id });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Ошибка сервера' });
    }
  });

  app.put('/rooms/:id/members', requireAuth, requireAdmin, async (req, res) => {
    try {
      const room = await findRoomById(req.params.id);
      if (!room) return res.status(404).json({ error: 'Комната не найдена' });
      if (room.access !== 'private')
        return res.status(400).json({ error: 'Участники только у закрытых комнат' });

      const { memberIds } = req.body ?? {};
      if (!Array.isArray(memberIds) || memberIds.some((id) => typeof id !== 'string'))
        return res.status(400).json({ error: 'Неверный список участников' });

      const unique = [...new Set(memberIds)];
      if (!(await userIdsExist(unique)))
        return res.status(400).json({ error: 'Неизвестный пользователь' });

      const updated = await setRoomMembers(room.id, unique);
      res.json(publicRoom(updated));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Ошибка сервера' });
    }
  });
}
