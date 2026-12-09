import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export function validateStagingTargets(env, resolved) {
  for (const name of ['STAGING_SUPABASE_PROJECT_REF','PRODUCTION_SUPABASE_PROJECT_REF']) {
    if (!/^[a-z]{20}$/.test(env[name] || '')) throw new Error(`Canonical Supabase ref required: ${name}`);
  }
  for (const name of ['VERCEL_PROJECT_ID','PRODUCTION_VERCEL_PROJECT_ID']) {
    if (!/^prj_[A-Za-z0-9]+$/.test(env[name] || '')) throw new Error(`Canonical Vercel project ID required: ${name}`);
  }
  if (!/^team_[A-Za-z0-9]+$/.test(env.VERCEL_ORG_ID || '')) throw new Error('Canonical Vercel team ID required');
  if (env.STAGING_SUPABASE_PROJECT_REF===env.PRODUCTION_SUPABASE_PROJECT_REF
    || env.VERCEL_PROJECT_ID===env.PRODUCTION_VERCEL_PROJECT_ID) throw new Error('Production target is forbidden');
  if (resolved && (resolved.projectId!==env.VERCEL_PROJECT_ID || resolved.orgId!==env.VERCEL_ORG_ID)) {
    throw new Error('Resolved staging project or team does not match');
  }
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  validateStagingTargets(process.env, process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2],'utf8')) : undefined);
}
