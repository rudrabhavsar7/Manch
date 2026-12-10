import { execFileSync } from 'node:child_process';

/** Accept only public build identity, never arbitrary environment values. */
export function resolveBuildMetadata({ gitCommit, vercelCommit, gitStatus, environment } = {}) {
  const validCommit = value => typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(value);
  return {
    commit: validCommit(gitCommit) ? gitCommit : validCommit(vercelCommit) ? vercelCommit : 'unknown',
    sourceDirty: typeof gitStatus !== 'string' || gitStatus.trim().length > 0,
    environment: environment === 'preview' ? 'staging'
      : ['development', 'test', 'staging', 'production'].includes(environment) ? environment : 'development',
  };
}

export function readBuildMetadata() {
  let gitCommit;
  let gitStatus;
  try {
    gitCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    gitStatus = execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { /* Missing Git metadata remains explicitly unknown/dirty. */ }
  return resolveBuildMetadata({ gitCommit, gitStatus, vercelCommit: process.env.VERCEL_GIT_COMMIT_SHA,
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV });
}
