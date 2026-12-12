import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {validateStagingTargets} from './staging-targets.mjs';

export async function inspectPublishedEntry(receipt,inspect) {
  const id=receipt.deployment?.id || receipt.id;
  assert(typeof id==='string' && /^dpl_[a-zA-Z0-9]+$/.test(id),'Staging entry deployment identity missing');
  const deployment=await inspect(id);
  assert.equal(deployment.id,id,'Staging entry deployment identity mismatch');
  assert.equal(deployment.name,'manch-staging','Staging entry project mismatch');
  assert.equal(deployment.readyState,'READY','Staging entry must be READY');
  return deployment;
}

export function createStagingEntryConfig(env) {
  validateStagingTargets(env);
  assert.equal(env.VERCEL_PROJECT_ID,'prj_es3uCLPZdbVSuY2scmBC3N0euhHh','Only the isolated staging project may publish an entry');
  assert.equal(env.VERCEL_ORG_ID,'team_4QqdVVdh1ZYR1Y4BbchmQ30B','Staging team mismatch');
  const target=new URL(env.STAGING_DEPLOYMENT_URL);
  assert(target.protocol==='https:' && /^manch-staging-[a-z0-9]+-rudra-bhavsars-projects\.vercel\.app$/.test(target.hostname),'An immutable staging deployment is required');
  assert(!target.username && !target.password && target.pathname==='/' && !target.search && !target.hash && !target.port,'Deployment URL must be a bare immutable origin');
  return {
    framework:null,buildCommand:'',installCommand:'',outputDirectory:'.',
    redirects:[
      {source:'/',destination:`${target.origin}/`,permanent:false},
      {source:'/:path*',destination:`${target.origin}/:path*`,permanent:false},
    ],
  };
}

export async function verifyStagingEntry(env,{fetch:request=fetch,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}) {
  createStagingEntryConfig(env);
  const expected=new URL(env.STAGING_DEPLOYMENT_URL).origin;
  let lastError;
  // The platform may take a few seconds to publish a new entry globally.
  for(let attempt=0;attempt<10;attempt++) {
    try {
      for(const suffix of ['/','/?entry=check','/auth/login?entry=check','/auth/callback?code=synthetic&next=%2Fdashboard']) {
        const response=await request(`https://manch-staging.vercel.app${suffix}`,{
          redirect:'manual',signal:AbortSignal.timeout(10000),
          headers:env.VERCEL_AUTOMATION_BYPASS_SECRET?{'x-vercel-protection-bypass':env.VERCEL_AUTOMATION_BYPASS_SECRET}:{},
        });
        assert.equal(response.status,307,'Staging entry must redirect, never serve application HTML');
        assert.equal(new URL(response.headers.get('location')).href,new URL(suffix,expected).href,'Entry must preserve path and query on the accepted deployment');
      }
      console.log('PASS staging entry: immutable destination, callback path and query preserved');
      return;
    }catch(error){lastError=error;}
    await sleep(2000);
  }
  throw lastError;
}

async function publishStagingEntry(env) {
  const config=createStagingEntryConfig(env);
  const linked=JSON.parse(fs.readFileSync('.vercel/project.json','utf8'));
  validateStagingTargets(env,linked);
  assert(env.npm_execpath,'Run staging publication through pnpm');
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'manch-staging-entry-'));
  try {
    fs.mkdirSync(path.join(directory,'.vercel'));
    fs.writeFileSync(path.join(directory,'.vercel/project.json'),JSON.stringify({projectId:env.VERCEL_PROJECT_ID,orgId:env.VERCEL_ORG_ID,projectName:'manch-staging'}));
    fs.writeFileSync(path.join(directory,'vercel.json'),JSON.stringify(config));
    // A root index can be served instead of a wildcard redirect. Keep only a
    // non-root fallback artifact; the explicit root route must always redirect.
    const target=new URL(env.STAGING_DEPLOYMENT_URL).origin;
    fs.writeFileSync(path.join(directory,'404.html'),`<!doctype html><title>Manch staging</title><p><a href="${target}/">Open the accepted staging app</a></p>`);
    // This default-environment deployment contains only redirects in the new
    // staging project. Never promote or deploy the separate live Manch project.
    const result=spawnSync(process.execPath,[env.npm_execpath,'dlx','vercel@68.9.0','deploy','--cwd',directory,'--prod','--yes','--json'],{env,encoding:'utf8',timeout:120000});
    if(result.status!==0)throw new Error(`Staging entry publication failed: ${result.stderr || result.error?.message || 'unknown error'}`);
    const receipt=JSON.parse(result.stdout);
    const deployment=await inspectPublishedEntry(receipt,async id=>{
      const inspected=spawnSync(process.execPath,[env.npm_execpath,'dlx','vercel@68.9.0','inspect',id,'--wait','--timeout','90s','--json'],{env,encoding:'utf8',timeout:120000});
      if(inspected.status!==0)throw new Error(`Staging entry inspection failed: ${inspected.stderr || inspected.error?.message || 'unknown error'}`);
      return JSON.parse(inspected.stdout);
    });
    console.log(`Published staging entry ${deployment.id}; application remains at ${env.STAGING_DEPLOYMENT_URL}`);
    await verifyStagingEntry(env);
  } finally {
    const resolved=path.resolve(directory);
    assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));
    assert(path.basename(resolved).startsWith('manch-staging-entry-'));
    fs.rmSync(resolved,{recursive:true,force:true});
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if(process.argv.includes('--verify'))await verifyStagingEntry(process.env);
  else await publishStagingEntry(process.env);
}
