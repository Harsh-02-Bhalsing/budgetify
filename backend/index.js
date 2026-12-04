const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');

const isProd = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET || (isProd ? null : 'dev-only-secret');
if (!JWT_SECRET) throw new Error('JWT_SECRET must be set in production');

const app = express();
app.use(express.json());
app.use(cors({ origin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',') }));

// ---------- helpers ----------
const sign = (user) => jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '7d' });
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const money = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

function auth(req, res, next) {
  try {
    const { id } = jwt.verify((req.headers.authorization || '').replace(/^Bearer /, ''), JWT_SECRET);
    const user = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(id);
    if (!user) throw new Error();
    req.user = user;
    next();
  } catch {
    bad(res, 'Please sign in to continue.', 401);
  }
}

// ---------- auth ----------
app.post('/api/auth/register', (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!name) return bad(res, 'Enter your name.');
  if (!/^\S+@\S+\.\S+$/.test(email)) return bad(res, 'Enter a valid email address.');
  if (password.length < 8) return bad(res, 'Password must be at least 8 characters.');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return bad(res, 'An account with this email already exists.', 409);
  const info = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
    .run(name, email, bcrypt.hashSync(password, 10));
  const user = { id: info.lastInsertRowid, name, email };
  res.status(201).json({ token: sign(user), user: publicUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(String(req.body.password || ''), user.password_hash))
    return bad(res, 'Email or password is incorrect.', 401);
  res.json({ token: sign(user), user: publicUser(user) });
});

app.get('/api/auth/me', auth, (req, res) => res.json(req.user));

// ---------- expenses ----------
app.get('/api/expenses', auth, (req, res) => {
  const rows = db.prepare('SELECT id, amount, description, spent_on FROM expenses WHERE user_id = ? ORDER BY spent_on DESC, id DESC LIMIT 500').all(req.user.id);
  res.json(rows);
});
app.post('/api/expenses', auth, (req, res) => {
  const amount = money(req.body.amount);
  const description = String(req.body.description || '').trim();
  const spent_on = req.body.spent_on;
  if (!amount) return bad(res, 'Enter an amount greater than zero.');
  if (!description) return bad(res, 'Add a short description.');
  if (!isDate(spent_on)) return bad(res, 'Choose a valid date.');
  const info = db.prepare('INSERT INTO expenses (user_id, amount, description, spent_on) VALUES (?, ?, ?, ?)')
    .run(req.user.id, amount, description, spent_on);
  res.status(201).json({ id: info.lastInsertRowid, amount, description, spent_on });
});
app.delete('/api/expenses/:id', auth, (req, res) => {
  db.prepare('DELETE FROM expenses WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

// ---------- friends ----------
// balance > 0: friend owes you.  balance < 0: you owe friend.
const friendsSql = `
  SELECT f.id, f.name,
    COALESCE(SUM(CASE t.type WHEN 'lent' THEN t.amount WHEN 'borrowed' THEN -t.amount END), 0) AS balance
  FROM friends f LEFT JOIN friend_transactions t ON t.friend_id = f.id
  WHERE f.user_id = ? GROUP BY f.id ORDER BY f.name COLLATE NOCASE`;

app.get('/api/friends', auth, (req, res) => {
  res.json(db.prepare(friendsSql).all(req.user.id).map((f) => ({ ...f, balance: Math.round(f.balance * 100) / 100 })));
});
app.post('/api/friends', auth, (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return bad(res, "Enter your friend's name.");
  const info = db.prepare('INSERT INTO friends (user_id, name) VALUES (?, ?)').run(req.user.id, name);
  res.status(201).json({ id: info.lastInsertRowid, name, balance: 0 });
});
app.delete('/api/friends/:id', auth, (req, res) => {
  db.prepare('DELETE FROM friends WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

const ownFriend = (req, res, next) => {
  const f = db.prepare('SELECT id FROM friends WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!f) return bad(res, 'Friend not found.', 404);
  next();
};
app.get('/api/friends/:id/transactions', auth, ownFriend, (req, res) => {
  res.json(db.prepare('SELECT id, type, amount, note, occurred_on FROM friend_transactions WHERE friend_id = ? ORDER BY occurred_on DESC, id DESC').all(req.params.id));
});
app.post('/api/friends/:id/transactions', auth, ownFriend, (req, res) => {
  const { type, occurred_on } = req.body;
  const amount = money(req.body.amount);
  const note = String(req.body.note || '').trim();
  if (!['lent', 'borrowed'].includes(type)) return bad(res, 'Choose lent or borrowed.');
  if (!amount) return bad(res, 'Enter an amount greater than zero.');
  if (!isDate(occurred_on)) return bad(res, 'Choose a valid date.');
  const info = db.prepare('INSERT INTO friend_transactions (friend_id, type, amount, note, occurred_on) VALUES (?, ?, ?, ?, ?)')
    .run(req.params.id, type, amount, note, occurred_on);
  res.status(201).json({ id: info.lastInsertRowid, type, amount, note, occurred_on });
});
app.delete('/api/friends/:id/transactions/:tid', auth, ownFriend, (req, res) => {
  db.prepare('DELETE FROM friend_transactions WHERE id = ? AND friend_id = ?').run(req.params.tid, req.params.id);
  res.json({ ok: true });
});

app.get('/', (req, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
