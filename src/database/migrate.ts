import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { Client } from 'pg';
import { databaseSsl } from '../config/settings';

/**
 * Applies supabase/migrations/*.sql in filename order, once each.
 * Works on Supabase and on a plain Postgres that has pgvector available.
 */
export async function runMigrations(
  url: string,
  dir: string = join(process.cwd(), 'supabase', 'migrations'),
): Promise<string[]> {
  const client = new Client({ connectionString: url, ssl: databaseSsl(url) });
  await client.connect();
  const applied: string[] = [];

  try {
    // Only one instance migrates at a time.
    await client.query('SELECT pg_advisory_lock(727274)');

    // The RLS policies call auth.uid(), which only Supabase provides.
    const auth = await client.query(
      "SELECT to_regprocedure('auth.uid()') IS NOT NULL AS present",
    );
    if (!auth.rows[0].present) {
      await client.query(
        'CREATE SCHEMA IF NOT EXISTS auth; ' +
          "CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT NULL::uuid';",
      );
    }

    await client.query(
      'CREATE TABLE IF NOT EXISTS public.schema_migrations (' +
        'name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    await client.query(
      'ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY',
    );

    const done = new Set<string>(
      (
        await client.query('SELECT name FROM public.schema_migrations')
      ).rows.map((row) => row.name),
    );

    const files = readdirSync(dir)
      .filter((file) => file.endsWith('.sql'))
      .sort();

    for (const file of files) {
      if (done.has(file)) continue;
      await client.query('BEGIN');
      try {
        await client.query(readFileSync(join(dir, file), 'utf-8'));
        await client.query(
          'INSERT INTO public.schema_migrations (name) VALUES ($1)',
          [file],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(
          `Migration ${file} failed: ${(error as Error).message}`,
        );
      }
      applied.push(file);
    }
  } finally {
    await client.end();
  }

  return applied;
}
