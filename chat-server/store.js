import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { query } from './db.js';

export function resolveRole(username) {
  return username === process.env.ADMIN_USERNAME ? 'admin' : 'user';
}

function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    passwordHash: row.password_hash,
    role: row.role,
  };
}

function mapRoom(row, memberIds = []) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    access: row.access,
    memberIds,
  };
}

function mapMessage(row) {
  if (!row) return null;
  return {
    id: row.id,
    roomId: row.room_id,
    authorId: row.author_id,
    username: row.username,
    text: row.text,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function readJsonIfExists(file) {
  const path = new URL(file, import.meta.url);
  if (!fs.existsSync(path)) return null;
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

export async function findUserById(id) {
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [id]);
  return mapUser(rows[0]);
}

export async function findUserByUsername(username) {
  const { rows } = await query('SELECT * FROM users WHERE username = $1', [username]);
  return mapUser(rows[0]);
}

export async function createUser({ id, username, passwordHash, role }) {
  const { rows } = await query(
    `INSERT INTO users (id, username, password_hash, role)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [id, username, passwordHash, role],
  );
  return mapUser(rows[0]);
}

export async function syncUserRole(user) {
  const role = resolveRole(user.username);
  if (user.role === role) return user;
  const { rows } = await query(
    'UPDATE users SET role = $1 WHERE id = $2 RETURNING *',
    [role, user.id],
  );
  return mapUser(rows[0]);
}

export async function userIdsExist(ids) {
  if (ids.length === 0) return true;
  const { rows } = await query(
    'SELECT COUNT(*)::int AS count FROM users WHERE id = ANY($1::uuid[])',
    [ids],
  );
  return rows[0].count === ids.length;
}

async function memberIdsForRoom(roomId) {
  const { rows } = await query(
    'SELECT user_id FROM room_members WHERE room_id = $1',
    [roomId],
  );
  return rows.map(({ user_id }) => user_id);
}

export async function listRooms() {
  const { rows } = await query('SELECT * FROM rooms ORDER BY name');
  const rooms = [];
  for (const row of rows) {
    const memberIds = row.access === 'private' ? await memberIdsForRoom(row.id) : [];
    rooms.push(mapRoom(row, memberIds));
  }
  return rooms;
}

export async function findRoomById(id) {
  const { rows } = await query('SELECT * FROM rooms WHERE id = $1', [id]);
  if (!rows[0]) return null;
  const memberIds =
    rows[0].access === 'private' ? await memberIdsForRoom(id) : [];
  return mapRoom(rows[0], memberIds);
}

export async function createRoom({ id, name, description, access }) {
  const { rows } = await query(
    `INSERT INTO rooms (id, name, description, access)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [id, name, description, access],
  );
  return mapRoom(rows[0], []);
}

export async function deleteRoom(id) {
  const { rowCount } = await query('DELETE FROM rooms WHERE id = $1', [id]);
  return rowCount > 0;
}

export async function setRoomMembers(roomId, memberIds) {
  await query('DELETE FROM room_members WHERE room_id = $1', [roomId]);
  for (const userId of memberIds) {
    await query(
      'INSERT INTO room_members (room_id, user_id) VALUES ($1, $2)',
      [roomId, userId],
    );
  }
  return findRoomById(roomId);
}

export async function listRecentMessages(roomId, limit = 20) {
  const { rows } = await query(
    `SELECT * FROM (
       SELECT * FROM messages
       WHERE room_id = $1
       ORDER BY created_at DESC
       LIMIT $2
     ) AS recent
     ORDER BY created_at ASC`,
    [roomId, limit],
  );
  return rows.map(mapMessage);
}

export async function createMessage(message) {
  const { rows } = await query(
    `INSERT INTO messages (id, room_id, author_id, username, text, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [
      message.id,
      message.roomId,
      message.authorId,
      message.username,
      message.text,
      message.createdAt,
    ],
  );
  return mapMessage(rows[0]);
}

export async function findMessageById(id) {
  const { rows } = await query('SELECT * FROM messages WHERE id = $1', [id]);
  return mapMessage(rows[0]);
}

export async function deleteMessage(id) {
  const { rowCount } = await query('DELETE FROM messages WHERE id = $1', [id]);
  return rowCount > 0;
}

async function importFromJson() {
  const users = readJsonIfExists('./users.json');
  const rooms = readJsonIfExists('./rooms.json');
  const messages = readJsonIfExists('./messages.json');

  if (Array.isArray(users)) {
    for (const user of users) {
      await query(
        `INSERT INTO users (id, username, password_hash, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO NOTHING`,
        [
          user.id,
          user.username,
          user.passwordHash,
          resolveRole(user.username),
        ],
      );
    }
  }

  if (Array.isArray(rooms)) {
    for (const room of rooms) {
      await query(
        `INSERT INTO rooms (id, name, description, access)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO NOTHING`,
        [room.id, room.name, room.description, room.access],
      );
      if (room.access === 'private' && Array.isArray(room.memberIds)) {
        for (const userId of room.memberIds) {
          await query(
            `INSERT INTO room_members (room_id, user_id)
             VALUES ($1, $2)
             ON CONFLICT DO NOTHING`,
            [room.id, userId],
          );
        }
      }
    }
  }

  if (Array.isArray(messages)) {
    for (const message of messages) {
      await query(
        `INSERT INTO messages (id, room_id, author_id, username, text, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [
          message.id,
          message.roomId,
          message.authorId,
          message.username,
          message.text,
          message.createdAt ?? new Date().toISOString(),
        ],
      );
    }
  }
}

async function seedDefaultRooms() {
  const defaults = [
    {
      id: randomUUID(),
      name: 'Общий',
      description: 'Общедоступная комната для всех авторизованных',
      access: 'public',
    },
    {
      id: randomUUID(),
      name: 'Учёба',
      description: 'Обсуждение учебных вопросов',
      access: 'public',
    },
    {
      id: randomUUID(),
      name: 'Закрытая',
      description: 'Только для допущенных участников',
      access: 'private',
    },
  ];
  for (const room of defaults) await createRoom(room);
}

export async function bootstrapStore() {
  const usersCount = (await query('SELECT COUNT(*)::int AS count FROM users')).rows[0]
    .count;
  const roomsCount = (await query('SELECT COUNT(*)::int AS count FROM rooms')).rows[0]
    .count;

  if (usersCount === 0 || roomsCount === 0) await importFromJson();

  const roomsAfter = (await query('SELECT COUNT(*)::int AS count FROM rooms')).rows[0]
    .count;
  if (roomsAfter === 0) await seedDefaultRooms();

  const { rows } = await query('SELECT id, username, role FROM users');
  for (const row of rows) {
    const role = resolveRole(row.username);
    if (row.role !== role)
      await query('UPDATE users SET role = $1 WHERE id = $2', [role, row.id]);
  }
}
