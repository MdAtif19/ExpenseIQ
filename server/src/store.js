import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

export function defaultDataFile() {
  return process.env.DATA_FILE || join(__dirname, '..', 'data', 'db.json');
}

/**
 * A tiny file-backed JSON store.
 *
 * This is a deliberate choice for this project: it lets the whole app run
 * with zero external services (no database server to install or host), which
 * makes it easy to clone and try. Writes are atomic — data is written to a
 * temporary file in the same directory and then renamed over the target, so a
 * crash mid-write cannot leave a half-written database file behind.
 *
 * The store interface (read/write of one document) is intentionally small so
 * it can be swapped for a real database (e.g. MongoDB or Postgres) later
 * without touching the route handlers.
 */
export class JsonStore {
  constructor(filePath = defaultDataFile()) {
    this.filePath = filePath;
    this.data = { users: [], transactions: [] };
    this.load();
  }

  load() {
    if (this.filePath === ':memory:') return;
    if (!existsSync(this.filePath)) return;
    const raw = readFileSync(this.filePath, 'utf8').trim();
    if (!raw) return;
    const parsed = JSON.parse(raw);
    this.data = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    };
  }

  save() {
    if (this.filePath === ':memory:') return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    renameSync(tmp, this.filePath); // atomic on the same filesystem
  }
}
