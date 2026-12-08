import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { getUsers, saveUsers, resolveRole } from './store.js';

const secret = process.env.JWT_SECRET;

export function verifyToken(token) {
  const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
  const user = getUsers().find((u) => u.id === payload.sub);
  if (!user) throw new Error('Пользователь не найден');
  user.role = resolveRole(user.username);
  return { user, exp: payload.exp };
}

export function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization ?? '';
    if (!header.startsWith('Bearer ')) throw new Error();
    const { user, exp } = verifyToken(header.slice(7));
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
  app.post('/register', (req, res) => {
    const users = getUsers();
    const { username, password } = req.body ?? {};
    if (
      typeof username !== 'string' ||
      !/^[a-zA-Z0-9_]{3,20}$/.test(username) ||
      typeof password !== 'string' ||
      password.length < 8 ||
      Buffer.byteLength(password, 'utf8') > 72
    )
      return res.status(400).json({ error: 'Неверные данные' });

    if (users.some((u) => u.username === username))
      return res.status(409).json({ error: 'Логин занят' });

    const user = {
      id: randomUUID(),
      username,
      passwordHash: bcrypt.hashSync(password, 10),
      role: resolveRole(username),
    };
    users.push(user);
    saveUsers();
    res.status(201).json({ username: user.username, role: user.role });
  });

  app.post('/login', (req, res) => {
    const { username, password } = req.body ?? {};
    const user = getUsers().find((u) => u.username === username);
    if (
      !user ||
      typeof password !== 'string' ||
      Buffer.byteLength(password, 'utf8') > 72 ||
      !bcrypt.compareSync(password, user.passwordHash)
    )
      return res.status(401).json({ error: 'Неверный логин или пароль' });

    user.role = resolveRole(user.username);
    const token = jwt.sign({ sub: user.id }, secret, {
      algorithm: 'HS256',
      expiresIn: '1h',
    });
    res.json({ token, username: user.username, role: user.role });
  });

  app.get('/me', requireAuth, (req, res) => {
    res.json({
      id: req.user.id,
      username: req.user.username,
      role: req.user.role,
    });
  });
}
