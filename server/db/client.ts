import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { config } from '../config.ts';

export interface DbQueryResult<T extends QueryResultRow = QueryResultRow> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<DbQueryResult<T>>;
}

export interface DbClient extends DbExecutor {
  kind: 'pg' | 'pglite';
  exec(sql: string): Promise<void>;
  withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/**
 * Wraps pg.Pool (Supabase / Neon Postgres) OR embedded PGlite (PostgreSQL WASM)
 * when DATABASE_URL is not configured. Both execute real PostgreSQL SQL,
 * parameterized queries ($1, $2, ...), TEXT[], JSONB, TIMESTAMPTZ, and transactions.
 */
export function createPgDb(connectionString: string): DbClient {
  const pool = new Pool({
    connectionString,
    ssl:
      connectionString.includes('localhost') ||
      connectionString.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
  });

  const client: DbClient = {
    kind: 'pg',
    async query<T extends QueryResultRow = QueryResultRow>(
      text: string,
      params?: unknown[],
    ): Promise<DbQueryResult<T>> {
      const res = await pool.query<T>(text, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },
    async withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      const pgClient: PoolClient = await pool.connect();
      try {
        await pgClient.query('BEGIN');
        const tx: DbExecutor = {
          async query<R extends QueryResultRow = QueryResultRow>(
            text: string,
            params?: unknown[],
          ): Promise<DbQueryResult<R>> {
            const res = await pgClient.query<R>(text, params);
            return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
          },
        };
        const result = await fn(tx);
        await pgClient.query('COMMIT');
        return result;
      } catch (err) {
        await pgClient.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        pgClient.release();
      }
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };

  return client;
}

export function createPGliteDb(options?: {
  dataDir?: string;
  inMemory?: boolean;
}): DbClient {
  let pgLite: PGlite;
  if (options?.inMemory) {
    pgLite = new PGlite();
  } else {
    const dir = options?.dataDir ?? config.pgliteDir;
    fs.mkdirSync(dir, { recursive: true });
    pgLite = new PGlite(dir);
  }

  // Single-connection PGlite serializes transactions via a promise queue,
  // mirroring how PostgreSQL serializes competing transactions on locked rows.
  let queue: Promise<unknown> = Promise.resolve();
  const runExclusive = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };

  const client: DbClient = {
    kind: 'pglite',
    async query<T extends QueryResultRow = QueryResultRow>(
      text: string,
      params?: unknown[],
    ): Promise<DbQueryResult<T>> {
      return runExclusive(async () => {
        const res = await pgLite.query<T>(text, params);
        return {
          rows: res.rows,
          rowCount: res.affectedRows ?? res.rows.length,
        };
      });
    },
    async exec(sql: string): Promise<void> {
      return runExclusive(async () => {
        await pgLite.exec(sql);
      });
    },
    async withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      return runExclusive(async () => {
        await pgLite.exec('BEGIN');
        const tx: DbExecutor = {
          async query<R extends QueryResultRow = QueryResultRow>(
            text: string,
            params?: unknown[],
          ): Promise<DbQueryResult<R>> {
            const res = await pgLite.query<R>(text, params);
            return {
              rows: res.rows,
              rowCount: res.affectedRows ?? res.rows.length,
            };
          },
        };
        try {
          const result = await fn(tx);
          await pgLite.exec('COMMIT');
          return result;
        } catch (err) {
          await pgLite.exec('ROLLBACK').catch(() => undefined);
          throw err;
        }
      });
    },
    async close(): Promise<void> {
      await pgLite.close();
    },
  };

  return client;
}

let activeDb: DbClient | null = null;

export function getDb(): DbClient {
  if (!activeDb) {
    activeDb = config.databaseUrl
      ? createPgDb(config.databaseUrl)
      : createPGliteDb({ dataDir: config.pgliteDir });
  }
  return activeDb;
}

export function setDb(db: DbClient): void {
  activeDb = db;
}
