import { loadConfig } from '../config.js';
import { PostgresRepository } from '../repositories/postgres.js';
import { loadSamples } from '../samples.js';
import { migrate } from './migrate.js';
import { createPool } from './pool.js';

/** Seeds the synthetic sample cases (idempotent: skips references that exist). */
const pool = createPool(loadConfig().databaseUrl);
try {
  await migrate(pool);
  const repo = new PostgresRepository(pool);
  for (const s of loadSamples()) {
    const reference = `SAMPLE-${s.id.toUpperCase()}`;
    const exists = await pool.query('SELECT 1 FROM cases WHERE reference = $1', [reference]);
    if (exists.rowCount) continue;
    await repo.createCase(reference, s.data);
    console.log(`Seeded ${reference}`);
  }
} finally {
  await pool.end();
}
