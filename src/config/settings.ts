/** Small helpers for environment settings that are read in more than one place. */

export function corsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.CORS_ORIGINS || 'http://localhost:3001')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function isDemoMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DEMO_MODE === 'true';
}

/**
 * TLS for Postgres. DB_SSL=true|false wins; otherwise TLS is used for every
 * host except a local one (localhost or the docker-compose "db" service).
 */
export function databaseSsl(
  url: string,
  env: NodeJS.ProcessEnv = process.env,
): false | { rejectUnauthorized: boolean } {
  let local = false;
  try {
    local = ['localhost', '127.0.0.1', 'db', ''].includes(
      new URL(url).hostname,
    );
  } catch {
    local = false;
  }
  const enabled = env.DB_SSL ? env.DB_SSL === 'true' : !local;
  return enabled ? { rejectUnauthorized: false } : false;
}
