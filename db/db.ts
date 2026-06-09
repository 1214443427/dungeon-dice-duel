import Database from 'better-sqlite3';
import type { Database as DatabaseType } from 'better-sqlite3';

export const db: DatabaseType = new Database('database.db')
