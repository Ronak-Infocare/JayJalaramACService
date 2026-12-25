import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runMigrations() {
  const host = process.env['SQL_HOST'];
  const database = process.env['SQL_DB_NAME'];
  const user = process.env['SQL_ADMIN_USER'] || process.env['SQL_USER'];
  const password = process.env['SQL_ADMIN_PASSWORD'] || process.env['SQL_PASSWORD'];

  if (!host || !database || !user || !password) {
    throw new Error('SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER (or SQL_USER), and password must be set.');
  }

  const pool = new Pool({ host, database, user, password, ssl: false });
  const migrationDb = drizzle(pool);

  try {
    const migrationsFolder = path.resolve(__dirname, '../../drizzle');
    console.log(`Applying migrations from ${migrationsFolder}...`);
    await migrate(migrationDb, { migrationsFolder });
    console.log('Migrations applied cleanly.');
  } finally {
    await pool.end();
  }
}

runMigrations().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
