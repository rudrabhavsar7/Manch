import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateStagingTargets } from './staging-targets.mjs';

const targets = {
  STAGING_SUPABASE_PROJECT_REF: 'abcdefghijklmnopqrst',
  PRODUCTION_SUPABASE_PROJECT_REF: 'bcdefghijklmnopqrstu',
  VERCEL_PROJECT_ID: 'prj_staging',
  PRODUCTION_VERCEL_PROJECT_ID: 'prj_production',
  VERCEL_ORG_ID: 'team_example',
};

test('accepts distinct canonical targets resolved to the expected project and team', () => {
  validateStagingTargets(targets, { projectId: 'prj_staging', orgId: 'team_example' });
});
test('rejects missing IDs, aliases, and production targets', () => {
  for (const changed of [
    { STAGING_SUPABASE_PROJECT_REF: undefined },
    { STAGING_SUPABASE_PROJECT_REF: 'manch-staging' },
    { STAGING_SUPABASE_PROJECT_REF: targets.PRODUCTION_SUPABASE_PROJECT_REF },
    { VERCEL_PROJECT_ID: 'manch-staging' },
    { VERCEL_PROJECT_ID: targets.PRODUCTION_VERCEL_PROJECT_ID },
    { VERCEL_ORG_ID: 'team-name' },
  ]) assert.throws(() => validateStagingTargets({ ...targets, ...changed }));
});
test('rejects a resolved project or team that differs from configured staging', () => {
  assert.throws(() => validateStagingTargets(targets, { projectId: 'prj_production', orgId: 'team_example' }));
  assert.throws(() => validateStagingTargets(targets, { projectId: 'prj_staging', orgId: 'team_other' }));
});
