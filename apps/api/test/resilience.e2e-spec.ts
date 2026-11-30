// The API must survive its database connections dropping (PostgreSQL or Docker restarted, the
// computer slept). Before the pool had an 'error' listener, this ended the whole process, and the web
// app then failed with "fetch failed", for example right after a Midtrans payment.
import { sql } from 'drizzle-orm';
import { bootTestApp, type TestContext } from './helpers';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await bootTestApp();
}, 60_000);

afterAll(async () => {
  await ctx?.close();
});

it('keeps serving after every database connection is terminated', async () => {
  expect((await ctx.http().get('/v1/events')).status).toBe(200); // the API's pool has open connections now
  const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    const killed = await ctx.db.execute(sql`select pg_terminate_backend(pid) as ok from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()`);
    expect(killed.rows.length).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 300));
    // Still alive, and new connections are opened as needed.
    expect((await ctx.http().get('/v1/events')).status).toBe(200);
    expect((await ctx.http().get('/v1/categories')).status).toBe(200);
  } finally {
    errors.mockRestore();
  }
});
