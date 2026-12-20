import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express from 'express';
import { hashPassword, requireAuth, signToken, verifyPassword } from './auth.js';
import { JsonStore } from './store.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function badRequest(res, message) {
  return res.status(400).json({ error: message });
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt };
}

function publicTransaction(tx) {
  const { userId, ...rest } = tx;
  return rest;
}

/** Validate/normalise a transaction payload. Returns { value } or { error }. */
function validateTransaction(body, { partial = false } = {}) {
  const value = {};
  const has = (k) => body != null && Object.prototype.hasOwnProperty.call(body, k);

  if (!partial || has('type')) {
    if (!['income', 'expense'].includes(body?.type)) {
      return { error: 'type must be "income" or "expense".' };
    }
    value.type = body.type;
  }
  if (!partial || has('amount')) {
    const amount = Number(body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { error: 'amount must be a number greater than 0.' };
    }
    // Store money rounded to 2 decimal places to avoid float drift in totals.
    value.amount = Math.round(amount * 100) / 100;
  }
  if (!partial || has('category')) {
    const category = typeof body?.category === 'string' ? body.category.trim() : '';
    if (!category || category.length > 50) {
      return { error: 'category is required (max 50 characters).' };
    }
    value.category = category;
  }
  if (has('description')) {
    if (typeof body.description !== 'string' || body.description.length > 200) {
      return { error: 'description must be a string (max 200 characters).' };
    }
    value.description = body.description.trim();
  } else if (!partial) {
    value.description = '';
  }
  if (!partial || has('date')) {
    const date = body?.date;
    if (typeof date !== 'string' || !DATE_RE.test(date) || Number.isNaN(Date.parse(date))) {
      return { error: 'date must be a valid date in YYYY-MM-DD format.' };
    }
    value.date = date;
  }
  if (partial && Object.keys(value).length === 0) {
    return { error: 'Provide at least one field to update.' };
  }
  return { value };
}

function applyFilters(transactions, query) {
  let result = transactions;
  if (query.type) result = result.filter((t) => t.type === query.type);
  if (query.category) {
    const c = String(query.category).toLowerCase();
    result = result.filter((t) => t.category.toLowerCase() === c);
  }
  if (query.from) result = result.filter((t) => t.date >= query.from);
  if (query.to) result = result.filter((t) => t.date <= query.to);
  if (query.search) {
    const q = String(query.search).toLowerCase();
    result = result.filter(
      (t) => t.description.toLowerCase().includes(q) || t.category.toLowerCase().includes(q),
    );
  }
  return result;
}

const round2 = (n) => Math.round(n * 100) / 100;

/** Aggregate totals, category-wise spending and monthly income vs expense. */
export function buildAnalytics(transactions) {
  let totalIncome = 0;
  let totalExpense = 0;
  const byCategory = new Map();
  const byMonth = new Map();

  for (const tx of transactions) {
    const month = tx.date.slice(0, 7); // YYYY-MM
    if (!byMonth.has(month)) byMonth.set(month, { month, income: 0, expense: 0 });
    const bucket = byMonth.get(month);

    if (tx.type === 'income') {
      totalIncome += tx.amount;
      bucket.income += tx.amount;
    } else {
      totalExpense += tx.amount;
      bucket.expense += tx.amount;
      byCategory.set(tx.category, (byCategory.get(tx.category) || 0) + tx.amount);
    }
  }

  return {
    totalIncome: round2(totalIncome),
    totalExpense: round2(totalExpense),
    balance: round2(totalIncome - totalExpense),
    transactionCount: transactions.length,
    categoryWise: [...byCategory.entries()]
      .map(([category, total]) => ({ category, total: round2(total) }))
      .sort((a, b) => b.total - a.total),
    monthly: [...byMonth.values()]
      .map((m) => ({
        month: m.month,
        income: round2(m.income),
        expense: round2(m.expense),
        net: round2(m.income - m.expense),
      }))
      .sort((a, b) => a.month.localeCompare(b.month)),
  };
}

export function createApp({ store, jwtSecret } = {}) {
  const db = store || new JsonStore();
  const secret = jwtSecret || process.env.JWT_SECRET || 'dev-only-secret-change-me';
  const app = express();

  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'expenseiq-api' }));

  // ---- Auth -------------------------------------------------------------
  app.post('/api/auth/register', async (req, res, next) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = req.body?.password;
      if (!name || name.length > 80) return badRequest(res, 'name is required (max 80 characters).');
      if (!EMAIL_RE.test(email)) return badRequest(res, 'A valid email is required.');
      if (typeof password !== 'string' || password.length < 8) {
        return badRequest(res, 'password must be at least 8 characters.');
      }
      if (db.data.users.some((u) => u.email === email)) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      const user = {
        id: randomUUID(),
        name,
        email,
        passwordHash: await hashPassword(password),
        createdAt: new Date().toISOString(),
      };
      db.data.users.push(user);
      db.save();
      return res.status(201).json({ token: signToken(user, secret), user: publicUser(user) });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = req.body?.password;
      if (!EMAIL_RE.test(email) || typeof password !== 'string' || !password) {
        return badRequest(res, 'email and password are required.');
      }
      const user = db.data.users.find((u) => u.email === email);
      // Same message either way so the endpoint does not reveal which
      // emails are registered.
      if (!user || !(await verifyPassword(password, user.passwordHash))) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
      return res.json({ token: signToken(user, secret), user: publicUser(user) });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/auth/me', requireAuth(secret), (req, res) => {
    const user = db.data.users.find((u) => u.id === req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    return res.json({ user: publicUser(user) });
  });

  // ---- Transactions (protected, per-user) -------------------------------
  const auth = requireAuth(secret);
  const ownTransactions = (userId) => db.data.transactions.filter((t) => t.userId === userId);

  app.get('/api/transactions', auth, (req, res) => {
    if (req.query.type && !['income', 'expense'].includes(req.query.type)) {
      return badRequest(res, 'type filter must be "income" or "expense".');
    }
    for (const key of ['from', 'to']) {
      if (req.query[key] && !DATE_RE.test(req.query[key])) {
        return badRequest(res, `${key} filter must be YYYY-MM-DD.`);
      }
    }
    const filtered = applyFilters(ownTransactions(req.user.id), req.query).sort((a, b) =>
      b.date.localeCompare(a.date),
    );
    return res.json({ transactions: filtered.map(publicTransaction), count: filtered.length });
  });

  app.post('/api/transactions', auth, (req, res) => {
    const { value, error } = validateTransaction(req.body);
    if (error) return badRequest(res, error);
    const now = new Date().toISOString();
    const tx = { id: randomUUID(), userId: req.user.id, ...value, createdAt: now, updatedAt: now };
    db.data.transactions.push(tx);
    db.save();
    return res.status(201).json({ transaction: publicTransaction(tx) });
  });

  app.get('/api/transactions/:id', auth, (req, res) => {
    const tx = db.data.transactions.find((t) => t.id === req.params.id && t.userId === req.user.id);
    if (!tx) return res.status(404).json({ error: 'Transaction not found.' });
    return res.json({ transaction: publicTransaction(tx) });
  });

  app.put('/api/transactions/:id', auth, (req, res) => {
    const tx = db.data.transactions.find((t) => t.id === req.params.id && t.userId === req.user.id);
    if (!tx) return res.status(404).json({ error: 'Transaction not found.' });
    const { value, error } = validateTransaction(req.body, { partial: true });
    if (error) return badRequest(res, error);
    Object.assign(tx, value, { updatedAt: new Date().toISOString() });
    db.save();
    return res.json({ transaction: publicTransaction(tx) });
  });

  app.delete('/api/transactions/:id', auth, (req, res) => {
    const index = db.data.transactions.findIndex(
      (t) => t.id === req.params.id && t.userId === req.user.id,
    );
    if (index === -1) return res.status(404).json({ error: 'Transaction not found.' });
    db.data.transactions.splice(index, 1);
    db.save();
    return res.status(204).send();
  });

  // ---- Analytics ----------------------------------------------------------
  app.get('/api/analytics', auth, (req, res) => {
    for (const key of ['from', 'to']) {
      if (req.query[key] && !DATE_RE.test(req.query[key])) {
        return badRequest(res, `${key} filter must be YYYY-MM-DD.`);
      }
    }
    const filtered = applyFilters(ownTransactions(req.user.id), {
      from: req.query.from,
      to: req.query.to,
    });
    return res.json(buildAnalytics(filtered));
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found.' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err?.type === 'entity.parse.failed') return badRequest(res, 'Request body must be valid JSON.');
    console.error(err);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
