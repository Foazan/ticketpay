import { Global, Inject, Injectable, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { createDatabase, type Database } from '@ticketpay/database';
import type { Pool } from 'pg';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

export const DB = Symbol('DB');
const POOL = Symbol('POOL');
const CONNECTION = Symbol('CONNECTION');

@Injectable()
class PoolCloser implements OnApplicationShutdown {
  constructor(@Inject(POOL) private readonly pool: Pool) {}
  async onApplicationShutdown() {
    await this.pool.end();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: CONNECTION,
      inject: [ENV],
      useFactory: (env: Env) => {
        const log = new Logger('Database');
        return createDatabase(env.DATABASE_URL, (err) => log.warn(`A database connection dropped (${err.message}); a new one is opened for the next query.`));
      },
    },
    { provide: DB, inject: [CONNECTION], useFactory: (c: { db: Database }) => c.db },
    { provide: POOL, inject: [CONNECTION], useFactory: (c: { pool: Pool }) => c.pool },
    PoolCloser,
  ],
  exports: [DB],
})
export class DbModule {}
export type { Database };
