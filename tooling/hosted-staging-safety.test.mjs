import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

const base={...process.env,
  STAGING_SUPABASE_PROJECT_REF:'jptintgbtccevxbczfud',
  PRODUCTION_SUPABASE_PROJECT_REF:'uedphvuuunnaeaopadfz',
  VERCEL_PROJECT_ID:'prj_es3uCLPZdbVSuY2scmBC3N0euhHh',
  STAGING_DEPLOYMENT_URL:'https://manch-staging.vercel.app',
  STAGING_SUPABASE_ANON_KEY:'',STAGING_SUPABASE_SERVICE_ROLE_KEY:'',
};
for(const [name,changed,message] of [
  ['missing backend',{STAGING_SUPABASE_PROJECT_REF:''},'Distinct canonical staging backend required'],
  ['production backend',{STAGING_SUPABASE_PROJECT_REF:base.PRODUCTION_SUPABASE_PROJECT_REF},'Distinct canonical staging backend required'],
  ['another backend',{STAGING_SUPABASE_PROJECT_REF:'abcdefghijklmnopqrst'},'Only the isolated Manch staging backend is supported'],
  ['production project',{VERCEL_PROJECT_ID:'prj_A9tVaQahTH4aVmwHQewlD2H4SqGz'},'Only the isolated Manch staging project is supported'],
  ['production deployment',{STAGING_DEPLOYMENT_URL:'https://manch.vercel.app'},'Only an isolated staging deployment is supported'],
  ['lookalike domain',{STAGING_DEPLOYMENT_URL:'https://manch-staging.evil.vercel.app'},'Only an isolated staging deployment is supported'],
])test(`hosted fixture guard rejects ${name} before credentials are consumed`,()=>{
  const result=spawnSync(process.execPath,['tooling/verify-hosted-staging.mjs'],{env:{...base,...changed},encoding:'utf8'});
  assert.notEqual(result.status,0);
  assert(result.stderr.includes(message));
});
