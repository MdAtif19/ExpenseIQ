import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createApp } from '../src/app.js';
import { hashPassword, verifyPassword } from '../src/auth.js';
import { JsonStore } from '../src/store.js';

let server;
let base;

before(async () => {
  const app = createApp({ store: new JsonStore(':memory:'), jwtSecret: 'test-secret' });
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

async function request(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

async function register(email = 'ada@example.com', password = 'correct-horse-9') {
  return request('/api/auth/register', {
    method: 'POST',
    body: { name: 'Ada Lovelace', email, password },
  });
}

describe('password hashing (scrypt)', () => {
  test('hashes are salted and verify only the correct password', async () => {
    const a = await hashPassword('correct-horse-9');
    const b = await hashPassword('correct-horse-9');
    assert.match(a, /^scrypt\$16384\$8\$1\$/);
    assert.notEqual(a, b, 'same password must produce different hashes (random salt)');
    assert.equal(await verifyPassword('correct-horse-9', a), true);
    assert.equal(await verifyPassword('wrong-password', a), false);
    assert.equal(await verifyPassword('correct-horse-9', 'not-a-hash'), false);
  });
});

describe('auth', () => {
  test('register returns 201 with a JWT and never leaks the password hash', async () => {
    const { status, json } = await register();
    assert.equal(status, 201);
    assert.equal(typeof json.token, 'string');
    assert.equal(json.user.email, 'ada@example.com');
    assert.equal(json.user.passwordHash, undefined);
  });

  test('duplicate email is rejected with 409, short password with 400', async () => {
    assert.equal((await register()).status, 409);
    const short = await register('short@example.com', 'short');
    assert.equal(short.status, 400);
    const badEmail = await request('/api/auth/register', {
      method: 'POST',
      body: { name: 'X', email: 'not-an-email', password: 'long-enough-1' },
    });
    assert.equal(badEmail.status, 400);
  });

  test('login succeeds with correct password and fails with wrong one', async () => {
    const ok = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'ada@example.com', password: 'correct-horse-9' },
    });
    assert.equal(ok.status, 200);
    assert.equal(typeof ok.json.token, 'string');

    const wrong = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'ada@example.com', password: 'wrong-password' },
    });
    assert.equal(wrong.status, 401);

    const unknown = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'nobody@example.com', password: 'whatever-123' },
    });
    assert.equal(unknown.status, 401);
    assert.equal(unknown.json.error, wrong.json.error);
  });

  test('protected routes reject missing and invalid tokens with 401', async () => {
    assert.equal((await request('/api/transactions')).status, 401);
    assert.equal((await request('/api/transactions', { token: 'not-a-jwt' })).status, 401);
    assert.equal((await request('/api/analytics')).status, 401);
  });
});

describe('transactions CRUD + user isolation', () => {
  let tokenA;
  let tokenB;
  let txId;

  before(async () => {
    tokenA = (await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'ada@example.com', password: 'correct-horse-9' },
    })).json.token;
    tokenB = (await register('grace@example.com')).json.token;
  });

  test('creates, reads, updates and deletes a transaction', async () => {
    const created = await request('/api/transactions', {
      method: 'POST',
      token: tokenA,
      body: { type: 'expense', amount: 499.5, category: 'Food', description: 'Groceries', date: '2026-01-05' },
    });
    assert.equal(created.status, 201);
    txId = created.json.transaction.id;
    assert.equal(created.json.transaction.amount, 499.5);
    assert.equal(created.json.transaction.userId, undefined);

    const fetched = await request(`/api/transactions/${txId}`, { token: tokenA });
    assert.equal(fetched.status, 200);
    assert.equal(fetched.json.transaction.category, 'Food');

    const updated = await request(`/api/transactions/${txId}`, {
      method: 'PUT',
      token: tokenA,
      body: { amount: 550 },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.transaction.amount, 550);
    assert.equal(updated.json.transaction.category, 'Food', 'partial update keeps other fields');
  });

  test('validation rejects bad type, amount and date with 400', async () => {
    for (const body of [
      { type: 'transfer', amount: 10, category: 'Food', date: '2026-01-05' },
      { type: 'expense', amount: -5, category: 'Food', date: '2026-01-05' },
      { type: 'expense', amount: 0, category: 'Food', date: '2026-01-05' },
      { type: 'expense', amount: 10, category: '', date: '2026-01-05' },
      { type: 'expense', amount: 10, category: 'Food', date: '05-01-2026' },
    ]) {
      const { status } = await request('/api/transactions', { method: 'POST', token: tokenA, body });
      assert.equal(status, 400, JSON.stringify(body));
    }
  });

  test("another user cannot see, edit or delete someone else's transaction", async () => {
    assert.equal((await request(`/api/transactions/${txId}`, { token: tokenB })).status, 404);
    assert.equal(
      (await request(`/api/transactions/${txId}`, { method: 'PUT', token: tokenB, body: { amount: 1 } })).status,
      404,
    );
    assert.equal(
      (await request(`/api/transactions/${txId}`, { method: 'DELETE', token: tokenB })).status,
      404,
    );
    const listB = await request('/api/transactions', { token: tokenB });
    assert.equal(listB.json.count, 0);
  });

  test('filters by type, category, date range and search', async () => {
    await request('/api/transactions', {
      method: 'POST',
      token: tokenA,
      body: { type: 'income', amount: 50000, category: 'Salary', description: 'January salary', date: '2026-01-01' },
    });
    const income = await request('/api/transactions?type=income', { token: tokenA });
    assert.equal(income.json.count, 1);
    const food = await request('/api/transactions?category=food', { token: tokenA });
    assert.equal(food.json.count, 1);
    const ranged = await request('/api/transactions?from=2026-01-02&to=2026-01-31', { token: tokenA });
    assert.equal(ranged.json.count, 1);
    const searched = await request('/api/transactions?search=salary', { token: tokenA });
    assert.equal(searched.json.count, 1);
  });

  test('delete removes the transaction', async () => {
    const del = await request(`/api/transactions/${txId}`, { method: 'DELETE', token: tokenA });
    assert.equal(del.status, 204);
    assert.equal((await request(`/api/transactions/${txId}`, { token: tokenA })).status, 404);
  });
});

describe('analytics', () => {
  test('aggregates totals, category-wise spending and monthly income vs expense', async () => {
    const token = (await register('analytics@example.com')).json.token;
    const seed = [
      { type: 'income', amount: 50000, category: 'Salary', date: '2026-01-01' },
      { type: 'expense', amount: 10000, category: 'Rent', date: '2026-01-03' },
      { type: 'expense', amount: 2500.5, category: 'Food', date: '2026-01-10' },
      { type: 'expense', amount: 1500.5, category: 'Food', date: '2026-02-02' },
      { type: 'income', amount: 50000, category: 'Salary', date: '2026-02-01' },
    ];
    for (const body of seed) {
      const { status } = await request('/api/transactions', { method: 'POST', token, body });
      assert.equal(status, 201);
    }

    const { status, json } = await request('/api/analytics', { token });
    assert.equal(status, 200);
    assert.equal(json.totalIncome, 100000);
    assert.equal(json.totalExpense, 14001);
    assert.equal(json.balance, 85999);
    assert.equal(json.transactionCount, 5);
    assert.deepEqual(json.categoryWise, [
      { category: 'Rent', total: 10000 },
      { category: 'Food', total: 4001 },
    ]);
    assert.deepEqual(json.monthly, [
      { month: '2026-01', income: 50000, expense: 12500.5, net: 37499.5 },
      { month: '2026-02', income: 50000, expense: 1500.5, net: 48499.5 },
    ]);

    const january = await request('/api/analytics?from=2026-01-01&to=2026-01-31', { token });
    assert.equal(january.json.totalIncome, 50000);
    assert.equal(january.json.transactionCount, 3);
  });

  test('empty account returns zeroed analytics', async () => {
    const token = (await register('empty@example.com')).json.token;
    const { json } = await request('/api/analytics', { token });
    assert.deepEqual(json, {
      totalIncome: 0,
      totalExpense: 0,
      balance: 0,
      transactionCount: 0,
      categoryWise: [],
      monthly: [],
    });
  });
});
