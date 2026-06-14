import Database from 'better-sqlite3';
import type { Database as DatabaseType } from 'better-sqlite3';
import { fileURLToPath } from 'node:url';
import { heroes } from './data/heroes.js';
import type { Hero } from './domain/diceGameEngine.js';

const DB_PATH = process.env.DATABASE_PATH ?? 'database.db';

/**
 * Create the application schema and seed the static hero roster.
 *
 * Mirrors the live schema exactly (heroes / users / runs). It is idempotent:
 * every statement uses `IF NOT EXISTS` / `INSERT OR IGNORE`, so re-running never
 * drops data and never trips the UNIQUE `heroes.name` constraint.
 *
 * NOTE — kept faithful to the current DB on purpose. Two things you may want to
 * tighten later (they change the structure, so they're left as-is here):
 *   - `users.username` is not UNIQUE; uniqueness is enforced in app code
 *     (db/auth.ts -> createNewUser). A `UNIQUE` constraint would be safer.
 *   - `runs.user_id` has no FOREIGN KEY referencing `users(id)`.
 */
export function initDatabase(dbPath: string = DB_PATH): void {
    const db: DatabaseType = new Database(dbPath);
    try {
        db.exec(`
            CREATE TABLE IF NOT EXISTS heroes (
                id INTEGER PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                attack_power NUMBER NOT NULL,
                defense_power NUMBER NOT NULL,
                max_hp NUMBER NOT NULL,
                image_url TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                full_name TEXT NOT NULL,
                username TEXT NOT NULL,
                password TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                total_battles INTEGER DEFAULT 0,
                wins INTEGER DEFAULT 0,
                losses INTEGER DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        `);

        // Seed the static roster. INSERT OR IGNORE keeps this idempotent: rows that
        // already exist (matched by primary key / UNIQUE name) are left untouched.
        const insert = db.prepare(`
            INSERT OR IGNORE INTO heroes
                (id, name, attack_power, defense_power, max_hp, image_url)
            VALUES
                (@id, @name, @attackPower, @defensePower, @maxHp, @imageUrl)
        `);

        const seed = db.transaction((rows: Hero[]) => {
            let inserted = 0;
            for (const hero of rows) inserted += insert.run(hero).changes;
            return inserted;
        });

        const inserted = seed(heroes);
        console.log(
            `Database ready at "${dbPath}" — ${inserted} new hero(es) seeded, ${heroes.length} in roster.`,
        );
    } finally {
        db.close();
    }
}

// Run as a one-shot script (`npx tsx initDatabase.ts`) without self-executing on import.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    initDatabase();
}
