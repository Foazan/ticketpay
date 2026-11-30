import { createDatabase } from './client';
import { databaseUrl } from './env';
import { DEMO_ACCOUNTS, seedDatabase } from './seed-fn';

/**
 * Hosted demo: fills a brand-new database with the demo data, and does nothing once any account exists.
 * Safe on every start, unlike `pnpm db:seed`, which empties every table first.
 */
async function main() {
  const { db, pool } = createDatabase(databaseUrl());
  try {
    const { rows } = await pool.query<{ n: string }>('select count(*)::text as n from users');
    if (Number(rows[0]?.n ?? 0) > 0) {
      console.log('Seed skipped: the database already has accounts.');
      return;
    }
    const result = await seedDatabase(db, { allowProduction: true });
    console.log(`Seeded an empty database: ${result.users} users, ${result.events} events.`);
    // The password is not printed: hosting logs are often visible to more people than the team.
    console.log(`Demo accounts: ${DEMO_ACCOUNTS.map((a) => a.email).join(', ')}`);
    if (!process.env.DEMO_PASSWORD?.trim()) console.warn('DEMO_PASSWORD is not set: the demo accounts use the public default password from the repository.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
