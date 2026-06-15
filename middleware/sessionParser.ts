import session from "express-session";
import SqliteStoreFactory from 'better-sqlite3-session-store';
import sqlite from "better-sqlite3";

const SqliteStore = SqliteStoreFactory(session);
// Point at a persistent volume in production via SESSION_DB_PATH (mirrors DATABASE_PATH).
const db = new sqlite(process.env.SESSION_DB_PATH ?? "sessions.db");

const secrets = [process.env.SESSION_SECRET, process.env.SESSION_SECRET_OLD]
    .filter(Boolean) as string[];

if (process.env.NODE_ENV === 'production' && secrets.length === 0) {
    throw new Error('SESSION_SECRET must be set in production');
}


export const sessionParser = session({
    store: new SqliteStore({
      client: db, 
      expired: {
        clear: true,
        intervalMs: 900000 //ms = 15min
      }
    }),
    secret: secrets.length ? secrets : ["dev-only-insecure-secret"],
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,                  // JS can't read it (XSS can't steal the session)
        secure: process.env.NODE_ENV === 'production', // HTTPS-only in prod; off for local http
        sameSite: 'lax',                 // blocks cross-site cookie sending (CSRF defense)
        maxAge: 1000 * 60 * 60 * 24 * 7, // 7-day idle window
    },
    name: 'ddd.sid',     // rename off the default 'connect.sid' (don't advertise the stack)
    rolling: true,       // refresh maxAge on each request → idle timeout, not fixed expiry

})