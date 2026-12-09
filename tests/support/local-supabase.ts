import { execFileSync } from 'node:child_process';
import { assertDisposableTestEnvironment } from './test-environment';

export function loadDisposableCredentials() {
  assertDisposableTestEnvironment();
  const pnpm = process.env.npm_execpath;
  if (!pnpm) throw new Error('Run disposable integration tests through pnpm');
  const result = execFileSync(process.execPath,[pnpm,'dlx','supabase@3.5.0','status','-o','json'],
    {encoding:'utf8',stdio:['ignore','pipe','pipe']});
  const status = JSON.parse(result.replace(/^\uFEFF/,'')) as Record<string,string>;
  if (status.API_URL!=='http://127.0.0.1:54321' || new URL(status.DB_URL).port!=='54322') {
    throw new Error('Expected disposable local credentials');
  }
  process.env.NEXT_PUBLIC_SUPABASE_URL=status.API_URL;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY=status.ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY=status.SERVICE_ROLE_KEY;
}
