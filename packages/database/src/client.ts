import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;

export function createDatabase(connectionString: string, onError: (err: Error) => void = (err) => console.error(`PostgreSQL connection error: ${err.message}`)): { db: Database; pool: Pool } {
  const pool = new Pool({ connectionString, max: 10 });
  // An idle connection can drop (PostgreSQL or Docker restarted, the computer slept). pg then emits
  // 'error' on the pool, and an unhandled 'error' event would end the whole process. The pool drops
  // that connection and opens a new one for the next query, so logging it is enough.
  pool.on('error', onError);
  const db = drizzle(pool, { schema, casing: 'snake_case' });
  return { db, pool };
}
