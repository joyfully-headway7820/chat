import fs from 'node:fs';
import { randomUUID } from 'node:crypto';

const usersFile = new URL('./users.json', import.meta.url);
const roomsFile = new URL('./rooms.json', import.meta.url);
const messagesFile = new URL('./messages.json', import.meta.url);

function readJson(file, fallback) {
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify(fallback, null, 2));
    return structuredClone(fallback);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function resolveRole(username) {
  return username === process.env.ADMIN_USERNAME ? 'admin' : 'user';
}

function seedRooms() {
  return [
    {
      id: randomUUID(),
      name: 'Общий',
      description: 'Общедоступная комната для всех авторизованных',
      access: 'public',
      memberIds: [],
    },
    {
      id: randomUUID(),
      name: 'Учёба',
      description: 'Обсуждение учебных вопросов',
      access: 'public',
      memberIds: [],
    },
    {
      id: randomUUID(),
      name: 'Закрытая',
      description: 'Только для допущенных участников',
      access: 'private',
      memberIds: [],
    },
  ];
}

const users = readJson(usersFile, []);
const rooms = readJson(roomsFile, []);
const messages = readJson(messagesFile, []);

for (const user of users) {
  const role = resolveRole(user.username);
  if (user.role !== role) {
    user.role = role;
  }
}
writeJson(usersFile, users);

if (rooms.length === 0) {
  rooms.push(...seedRooms());
  writeJson(roomsFile, rooms);
}

export function getUsers() {
  return users;
}

export function saveUsers() {
  writeJson(usersFile, users);
}

export function getRooms() {
  return rooms;
}

export function saveRooms() {
  writeJson(roomsFile, rooms);
}

export function getMessages() {
  return messages;
}

export function saveMessages() {
  writeJson(messagesFile, messages);
}

export { resolveRole };
