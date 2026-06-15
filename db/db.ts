import Database from 'better-sqlite3';
import type { Database as DatabaseType } from 'better-sqlite3';

const DB_PATH = process.env.DATABASE_PATH ?? 'database.db';

export const db: DatabaseType = new Database(DB_PATH)
