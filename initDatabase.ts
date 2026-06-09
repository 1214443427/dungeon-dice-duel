import Database from 'better-sqlite3';
import {heroes} from './data/heroes.js'
import type { Hero } from './domain/diceGameEngine.js';

const db = new Database('database.db');

db.prepare(`CREATE TABLE IF NOT EXISTS heroes (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    attack_power NUMBER NOT NULL,
    defense_power NUMBER NOT NULL,
    max_hp NUMBER NOT NULL,
    image_url TEXT NOT NULL,
);`).run()

const insert = db.prepare(`INSERT INTO heroes 
    (id, name, attack_power, defense_power, max_hp, image_url) 
    VALUES 
    (@id, @name, @attackPower, @defensePower, @maxHp, @imageUrl)
    `);

const insertMany = db.transaction((heroes: Hero[]) => {
  for (const hero of heroes) insert.run(hero);
});

insertMany(heroes)

