import { spawn, spawnSync } from 'node:child_process';
import { assertDisposableTestEnvironment } from '../tests/support/test-environment.ts';

assertDisposableTestEnvironment();
const pnpm = process.env.npm_execpath;
if (!pnpm) throw new Error('Start the disposable E2E server through pnpm');
const statusResult = spawnSync(process.execPath, [pnpm,'dlx','supabase@3.5.0','status','-o','json'], {encoding:'utf8'});
if (statusResult.status !== 0) throw new Error('Disposable local Supabase is unavailable');
const status = JSON.parse(statusResult.stdout.replace(/^\uFEFF/,''));
if (status.API_URL !== 'http://127.0.0.1:54321' || new URL(status.DB_URL).port !== '54322') {
  throw new Error('Refusing a nonlocal E2E backend');
}
const env = {...process.env, NODE_ENV:'production', NEXT_PUBLIC_SUPABASE_URL:status.API_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY:status.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY:status.SERVICE_ROLE_KEY};
// Rebuild with verified local credentials: runtime env alone cannot replace
// NEXT_PUBLIC_* values already embedded in a previous production bundle.
const build = spawnSync(process.execPath, [pnpm,'build'], {env,stdio:'inherit'});
if (build.status !== 0) process.exit(build.status || 1);
const server = spawn(process.execPath, [pnpm,'exec','next','start','-p','3100'], {env,stdio:'inherit'});
for (const signal of ['SIGTERM','SIGINT']) process.on(signal, () => server.kill(signal));
server.on('exit', code => process.exit(code || 0));
