# ExpenseIQ — Full-Stack Personal Finance Tracker

ExpenseIQ is a full-stack expense-tracking app: a React frontend, a Node.js
REST API backend, JWT authentication, and scrypt password hashing. It provides
CRUD APIs for transactions and an analytics endpoint that aggregates
income/expense totals and category-wise spending, visualised in the UI with
live Chart.js charts.

## Live demo

<!-- LIVE_DEMO_URL: replace with the production Vercel URL once deployed -->

A one-click Vercel deployment is configured in this repo (`vercel.json` +
`api/index.js`): the React build is served statically and the Express API
runs as a serverless function in the same deployment. Once deployed, log in
with the seeded demo account:

- **Email:** `demo@expenseiq.app`
- **Password:** `demo1234`

> **Demo-data note:** on Vercel the JSON store lives in `/tmp`, so demo
> data resets whenever the serverless instance cold-starts or redeploys.
> That is intentional for a public demo — don't store real finances in it.
> A production deployment should swap `server/src/store.js` for a real
> database (see "Storage choice" below).

<!-- Screenshots: add dashboard + charts screenshots here -->

## Features

- **Accounts** — register and log in; passwords are hashed with scrypt
  (per-password random salt), sessions are JWTs sent as
  `Authorization: Bearer <token>`.
- **Transactions** — create, edit, delete and list income/expense entries
  with amount, category, description and date.
- **Filtering** — search text, type, category and date range, applied
  server-side.
- **Dashboard** — total income, total expenses, balance and transaction
  count at a glance.
- **Live charts (Chart.js)** — a doughnut chart of spending by category and
  a bar chart of monthly income vs expenses, both driven by the
  `/api/analytics` endpoint and refreshed after every change.
- **Per-user isolation** — every transaction belongs to one user; another
  user's records are invisible (the API returns `404`, not `403`, so record
  existence is not leaked).
- **Validation & status codes** — `400` for invalid input, `401` for
  missing/invalid tokens or bad credentials, `404` for unknown records,
  `409` for duplicate registration.

## Tech stack

| Layer    | Technology                                             |
| -------- | ------------------------------------------------------ |
| Frontend | React 18, Vite, Chart.js + react-chartjs-2             |
| Backend  | Node.js (>= 20), Express, jsonwebtoken, Node `crypto`  |
| Auth     | JWT (Bearer), scrypt password hashing (`crypto.scrypt`)|
| Storage  | File-backed JSON store with atomic writes (see below)  |
| Tests    | Node's built-in test runner (`node:test`)              |

## Architecture

```
Browser (React + Vite, Chart.js)
        │  fetch, Authorization: Bearer <JWT>
        ▼
Express REST API  ──  /api/auth/*          register / login / me
                  ──  /api/transactions    protected CRUD + filters
                  ──  /api/analytics       totals, category-wise, monthly
        │
        ▼
JSON file store (atomic write-then-rename), path via DATA_FILE
```

### Storage choice (honest note)

Persistence is a **file-backed JSON store**, not a database server. This is
deliberate: the whole project runs anywhere with zero external services — no
database to install or host just to try it. Writes are atomic (write to a
temp file in the same directory, then rename over the target), so a crash
mid-write cannot corrupt the data file. The store surface is tiny
(`server/src/store.js`), so swapping it for MongoDB/Postgres later means
changing one module, not the routes. It is a good fit for a single-instance
personal app; it is not designed for concurrent multi-instance deployments.

## Getting started

Prerequisites: Node.js >= 20 and npm.

```bash
git clone <this-repo>
cd ExpenseIQ

# Install backend + frontend dependencies
npm run install:all
```

### 1. Backend

```bash
cp server/.env.example server/.env   # then set a real JWT_SECRET
npm run dev:server                   # http://localhost:4000 (auto-restart)
# or: npm start                      # production-style start
```

### 2. Frontend

```bash
npm run dev:client                   # http://localhost:5173
```

In development Vite proxies `/api` to `http://localhost:4000`, so no extra
configuration is needed. Open http://localhost:5173, create an account, and
add transactions — the dashboard and charts update immediately.

### Production build (frontend)

```bash
npm run build                        # outputs client/dist/
npm run preview --prefix client      # preview the built app
```

If the API is deployed on a different origin, set `VITE_API_URL` in
`client/.env` before building (see `client/.env.example`) and set
`CORS_ORIGIN` on the server to the frontend's origin.

### Deploying to Vercel (single deployment)

The repo root is Vercel-ready — no dashboard build settings needed:

1. Import this repository in Vercel (root directory = repo root).
2. Set the `JWT_SECRET` environment variable to a long random string.
3. Deploy. `vercel.json` builds the client (`client/dist`) and rewrites
   `/api/*` to the serverless function in `api/index.js`, which wraps the
   same Express app as `server/src/app.js` and seeds the demo account
   above when its store is empty.

### Environment variables

Backend (`server/.env`, see `server/.env.example`):

| Variable         | Default              | Purpose                                  |
| ---------------- | -------------------- | ---------------------------------------- |
| `PORT`           | `4000`               | API port                                 |
| `JWT_SECRET`     | dev fallback (warns) | Secret used to sign JWTs — set in prod   |
| `JWT_EXPIRES_IN` | `7d`                 | Token lifetime                           |
| `DATA_FILE`      | `server/data/db.json`| JSON store path (created automatically)  |
| `CORS_ORIGIN`    | reflect any origin   | Comma-separated allowed origins          |

Frontend (`client/.env`, see `client/.env.example`):

| Variable       | Default | Purpose                                        |
| -------------- | ------- | ---------------------------------------------- |
| `VITE_API_URL` | `/api`  | API base URL when not proxied / same-origin    |

## API reference

All request/response bodies are JSON. Protected routes require
`Authorization: Bearer <token>`. Errors look like `{ "error": "message" }`.

| Method | Route                  | Auth | Description                                   |
| ------ | ---------------------- | ---- | --------------------------------------------- |
| GET    | `/api/health`          | No   | Health check                                  |
| POST   | `/api/auth/register`   | No   | Create account, returns JWT + user            |
| POST   | `/api/auth/login`      | No   | Log in, returns JWT + user                    |
| GET    | `/api/auth/me`         | Yes  | Current user                                  |
| GET    | `/api/transactions`    | Yes  | List own transactions (filters below)         |
| POST   | `/api/transactions`    | Yes  | Create a transaction                          |
| GET    | `/api/transactions/:id`| Yes  | Get one own transaction                       |
| PUT    | `/api/transactions/:id`| Yes  | Update (partial fields allowed)               |
| DELETE | `/api/transactions/:id`| Yes  | Delete (`204 No Content`)                     |
| GET    | `/api/analytics`       | Yes  | Totals, category-wise, monthly aggregation    |

List filters: `type=income|expense`, `category=Food`, `from=YYYY-MM-DD`,
`to=YYYY-MM-DD`, `search=text`. Analytics accepts `from`/`to`.

### Examples

Register:

```bash
curl -X POST http://localhost:4000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Md Atif","email":"mdatifaslam19@gmail.com","password":"a-strong-password"}'
```

```json
{
  "token": "<jwt>",
  "user": { "id": "…", "name": "Md Atif", "email": "mdatifaslam19@gmail.com", "createdAt": "2026-12-20T12:00:00.000Z" }
}
```

Create a transaction:

```bash
curl -X POST http://localhost:4000/api/transactions \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <jwt>' \
  -d '{"type":"expense","amount":499.5,"category":"Food","description":"Groceries","date":"2026-12-20"}'
```

```json
{
  "transaction": {
    "id": "…", "type": "expense", "amount": 499.5, "category": "Food",
    "description": "Groceries", "date": "2026-12-20",
    "createdAt": "…", "updatedAt": "…"
  }
}
```

Analytics:

```bash
curl http://localhost:4000/api/analytics -H 'Authorization: Bearer <jwt>'
```

```json
{
  "totalIncome": 50000,
  "totalExpense": 13499.5,
  "balance": 36500.5,
  "transactionCount": 4,
  "categoryWise": [
    { "category": "Rent", "total": 10000 },
    { "category": "Food", "total": 3499.5 }
  ],
  "monthly": [
    { "month": "2026-12", "income": 50000, "expense": 13499.5, "net": 36500.5 }
  ]
}
```

## Project structure

```
ExpenseIQ/
├── api/index.js             # Vercel serverless entry (wraps the Express app)
├── vercel.json              # single-deployment build + /api rewrite
├── client/                  # React + Vite frontend
│   ├── index.html
│   ├── vite.config.js       # dev proxy /api -> localhost:4000
│   └── src/
│       ├── api.js           # API client, JWT in Authorization header
│       ├── App.jsx          # dashboard composition
│       └── components/      # AuthForm, Charts, TransactionForm/List
├── server/                  # Node.js + Express REST API
│   ├── src/
│   │   ├── index.js         # entry point (PORT, env)
│   │   ├── app.js           # routes, validation, analytics aggregation
│   │   ├── auth.js          # scrypt hashing, JWT sign/verify, middleware
│   │   └── store.js         # atomic JSON file store
│   └── test/api.test.js     # node:test API tests
├── .env.example
└── package.json             # convenience scripts for both halves
```

## Design decisions

- **scrypt for passwords** — a memory-hard KDF from Node's built-in
  `crypto`, so no native dependency is needed. Each password gets a fresh
  16-byte random salt; cost parameters (`N=16384, r=8, p=1`) are stored
  alongside the hash (`scrypt$N$r$p$salt$hash`) so they can be raised later
  without invalidating existing passwords. Verification uses
  `timingSafeEqual` to avoid timing attacks.
- **JWT auth** — stateless Bearer tokens keep the API simple and let the
  React app authenticate without server sessions. Login returns the same
  error for unknown email and wrong password, so the endpoint does not
  reveal which emails are registered.
- **Analytics aggregation on the server** — `GET /api/analytics` computes
  income/expense totals, balance, category-wise spending and monthly
  income-vs-expense in one pass, so the frontend charts render exactly what
  the API reports and stay correct as data grows.
- **Money handling** — amounts are validated as finite numbers > 0 and
  rounded to 2 decimal places on write and in aggregates, avoiding float
  drift in totals.
- **File-backed store** — zero external services to run; see the storage
  note above for the trade-off.

## Testing

Automated API tests use Node's built-in test runner against the real HTTP
API (ephemeral port, in-memory store), covering password hashing, register /
login (including wrong-password and duplicate-email cases), token
enforcement, transaction CRUD, validation, per-user isolation, filtering,
and analytics aggregation.

```bash
npm test                  # from the repo root
# or: npm test --prefix server
```

## Author

Md Atif — [mdatifaslam19@gmail.com](mailto:mdatifaslam19@gmail.com)

## License

MIT — see [LICENSE](LICENSE).
