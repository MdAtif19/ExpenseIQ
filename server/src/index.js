import 'dotenv/config';
import { createApp } from './app.js';

const port = Number(process.env.PORT || 4000);

if (!process.env.JWT_SECRET) {
  console.warn(
    '[expenseiq] JWT_SECRET is not set — using an insecure development secret. ' +
      'Set JWT_SECRET in server/.env before deploying.',
  );
}

const app = createApp();
app.listen(port, () => {
  console.log(`[expenseiq] API listening on http://localhost:${port}`);
});
