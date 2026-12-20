// Vercel serverless entry point: wraps the same Express app used locally
// (server/src/app.js) so the React frontend and the REST API deploy as ONE
// Vercel deployment — static build from client/dist, /api/* handled here.
//
// Demo-data caveat (documented in the README): Vercel functions have an
// ephemeral filesystem, so the JSON store lives in /tmp. Data survives
// while the function instance stays warm and resets on cold starts /
// redeploys. That is fine for a public demo; a production deployment
// should swap server/src/store.js for a real database.
import { randomUUID } from 'node:crypto';
import { createApp } from '../server/src/app.js';
import { hashPassword } from '../server/src/auth.js';
import { JsonStore } from '../server/src/store.js';

process.env.DATA_FILE ||= '/tmp/expenseiq-db.json';

const store = new JsonStore(process.env.DATA_FILE);
const app = createApp({ store });

// Seed a demo account (only when the store is empty) so visitors can log
// in immediately instead of registering. Credentials are in the README.
async function seedDemoAccount() {
  if (store.data.users.length > 0) return;
  const user = {
    id: randomUUID(),
    name: 'Demo User',
    email: 'demo@expenseiq.app',
    passwordHash: await hashPassword('demo1234'),
    createdAt: new Date().toISOString(),
  };
  store.data.users.push(user);

  const now = new Date();
  const day = (offset) => {
    const d = new Date(now.getFullYear(), now.getMonth(), Math.max(1, now.getDate() - offset));
    return d.toISOString().slice(0, 10);
  };
  const samples = [
    ['income', 60000, 'Salary', 'Monthly salary', 12],
    ['expense', 12000, 'Rent', 'House rent', 11],
    ['expense', 3450, 'Food', 'Groceries', 6],
    ['expense', 899, 'Transport', 'Metro card recharge', 4],
    ['expense', 1499, 'Bills', 'Electricity bill', 3],
    ['expense', 649, 'Entertainment', 'Movie tickets', 1],
    ['income', 5000, 'Freelance', 'Freelance project', 2],
  ];
  for (const [type, amount, category, description, offset] of samples) {
    const ts = new Date().toISOString();
    store.data.transactions.push({
      id: randomUUID(),
      userId: user.id,
      type,
      amount,
      category,
      description,
      date: day(offset),
      createdAt: ts,
      updatedAt: ts,
    });
  }
  store.save();
}

const ready = seedDemoAccount();

export default async function handler(req, res) {
  await ready;
  return app(req, res);
}
