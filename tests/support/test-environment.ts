type Environment = Record<string, string | undefined>;

/** Destructive fixtures are restricted to the disposable local Supabase stack. */
export function assertDisposableTestEnvironment(env: Environment = process.env) {
  const failure = () => new Error('E2E writes require an explicitly selected disposable local environment.');
  if (env.MANCH_E2E_RESET !== 'local-disposable') throw failure();

  const targets = [
    [env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', 'postgresql:', '54322'],
    [env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321', 'http:', '54321'],
    [env.PLAYWRIGHT_TEST_BASE_URL || 'http://127.0.0.1:3100', 'http:', '3100'],
  ];
  for (const [value, protocol, port] of targets) {
    let url: URL;
    try { url = new URL(value); } catch { throw failure(); }
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
      || url.protocol !== protocol || url.port !== port
      || url.search || url.hash) throw failure();
    if (protocol === 'postgresql:' && url.pathname !== '/postgres') throw failure();
  }
}
