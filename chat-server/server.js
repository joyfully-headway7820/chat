import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { migrate } from './db.js';
import { bootstrapStore } from './store.js';
import { registerAuthRoutes } from './auth.js';
import { registerRoomRoutes } from './rooms.js';
import { registerChat } from './chat.js';

const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32 || secret === 'YOUR_SECRET')
  throw new Error('Укажите секрет JWT в .env');

if (!process.env.ADMIN_USERNAME)
  throw new Error('Укажите ADMIN_USERNAME в .env');

const app = express();
const origin = 'http://localhost:4200';
app.use(cors({ origin }));
app.use(express.json({ limit: '16kb' }));

registerAuthRoutes(app);
registerRoomRoutes(app);

const server = createServer(app);
const io = new Server(server, { cors: { origin } });
registerChat(io);

await migrate();
await bootstrapStore();

server.listen(3000, '127.0.0.1', () => {
  console.log('API: http://127.0.0.1:3000');
});
