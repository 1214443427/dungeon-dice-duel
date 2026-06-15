// Ambient declaration for `better-sqlite3-session-store` (ships no types).
// The package's default export is a factory: you pass it the `express-session`
// module (it reads `.Store`), and it returns a Store subclass constructor.
//   const SqliteStore = SqliteStoreFactory(session)
//   new SqliteStore({ client: db, expired: { clear, intervalMs } })
declare module 'better-sqlite3-session-store' {
  import type { Store } from 'express-session';

  interface SqliteStoreOptions {
    /** An open better-sqlite3 database connection. */
    client: import('better-sqlite3').Database;
    /** Periodic clearing of expired sessions. */
    expired?: {
      clear?: boolean;
      intervalMs?: number;
    };
  }

  export default function connectSqlite3(
    session: { Store: typeof Store },
  ): new (options: SqliteStoreOptions) => Store;
}
