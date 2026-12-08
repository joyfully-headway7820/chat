import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import {
  findUserById,
  findUserByUsername,
  createUser,
  syncUserRole,
  resolveRole,
} from './store.js';

const secret = process.env.JWT_SECRET;

export async function verifyToken(token) {
  const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
  const found = await findUserById(payload.sub);
  if (!found) throw new Error('Пользователь не найден');
  const user = await syncUserRole(found);
  return { user, exp: payload.exp };
}

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization ?? '';
    if (!header.startsWith('Bearer ')) throw new Error();
    const { user, exp } = await verifyToken(header.slice(7));
    req.user = user;
    req.tokenExp = exp;
    next();
  } catch {
    res.status(401).json({ error: 'Требуется авторизация' });
  }
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin')
    return res.status(403).json({ error: 'Недостаточно прав' });
  next();
}

export function registerAuthRoutes(app) {
  app.post('/register', async (req, res) => {
    try {
      const { username, password } = req.body ?? {};
      if (
        typeof username !== 'string' ||
        !/^[a-zA-Z0-9_]{3,20}$/.test(username) ||
        typeof password !== 'string' ||
        password.length < 8 ||
        Buffer.byteLength(password, 'utf8') > 72
      )
        return res.status(400).json({ error: 'Неверные данные' });

      if (await findUserByUsername(username))
        return res.status(409).json({ error: 'Логин занят' });

      const user = await createUser({
        id: randomUUID(),
        username,
        passwordHash: bcrypt.hashSync(password, 10),
        role: resolveRole(username),
      });
      res.status(201).json({ username: user.username, role: user.role });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Ошибка сервера' });
    }
  });

  app.post('/login', async (req, res) => {
    try {
      const { username, password } = req.body ?? {};
      const found = await findUserByUsername(username);
      if (
        !found ||
        typeof password !== 'string' ||
        Buffer.byteLength(password, 'utf8') > 72 ||
        !bcrypt.compareSync(password, found.passwordHash)
      )
        return res.status(401).json({ error: 'Неверный логин или пароль' });

      const user = await syncUserRole(found);
      const token = jwt.sign({ sub: user.id }, secret, {
        algorithm: 'HS256',
        expiresIn: '1h',
      });
      res.json({ token, username: user.username, role: user.role });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Ошибка сервера' });
    }
  });

  app.get('/me', requireAuth, (req, res) => {
    res.json({
      id: req.user.id,
      username: req.user.username,
      role: req.user.role,
    });
  });
}
