import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStagingEntryConfig,inspectPublishedEntry,verifyStagingEntry} from './staging-entry.mjs';

const env={
  STAGING_SUPABASE_PROJECT_REF:'jptintgbtccevxbczfud',PRODUCTION_SUPABASE_PROJECT_REF:'uedphvuuunnaeaopadfz',
  VERCEL_PROJECT_ID:'prj_es3uCLPZdbVSuY2scmBC3N0euhHh',PRODUCTION_VERCEL_PROJECT_ID:'prj_A9tVaQahTH4aVmwHQewlD2H4SqGz',
  VERCEL_ORG_ID:'team_4QqdVVdh1ZYR1Y4BbchmQ30B',
  STAGING_DEPLOYMENT_URL:'https://manch-staging-6x9xmjf7f-rudra-bhavsars-projects.vercel.app',
};
test('checks actual deployment readiness instead of trusting a deployment receipt field',async()=>{
 const entry={id:'dpl_testEntry',name:'manch-staging',readyState:'READY'};
 const inspected=[];
 const inspect=async id=>{inspected.push(id);return entry;};
 assert.deepEqual(await inspectPublishedEntry({deployment:{id:entry.id}},inspect),entry);
 assert.deepEqual(await inspectPublishedEntry({id:entry.id},inspect),entry);
 assert.deepEqual(inspected,[entry.id,entry.id]);
 for(const readyState of [undefined,'BUILDING','ERROR']){
  await assert.rejects(inspectPublishedEntry({deployment:{id:entry.id}},async()=>({...entry,readyState})),/READY/);
 }
 await assert.rejects(inspectPublishedEntry({deployment:{id:entry.id}},async()=>({...entry,id:'dpl_other'})),/identity/);
 await assert.rejects(inspectPublishedEntry({deployment:{id:entry.id}},async()=>({...entry,name:'manch'})),/project/);
});
test('staging entry redirects every path to the immutable deployment without serving app assets',()=>{
  const config=createStagingEntryConfig(env);
  assert.equal(config.framework,null);
  assert.equal(config.buildCommand,'');
  assert.deepEqual(config.redirects,[
    {source:'/',destination:`${env.STAGING_DEPLOYMENT_URL}/`,permanent:false},
    {source:'/:path*',destination:`${env.STAGING_DEPLOYMENT_URL}/:path*`,permanent:false},
  ]);
});

test('entry verification rejects a broken homepage even when login and callbacks redirect',async t=>{
  const checked=[];
  const mockFetch=async url=>{
      const input=new URL(url);checked.push(input.pathname);
      return input.pathname==='/'?new Response('Opening the accepted staging deployment.',{status:200})
        :new Response(null,{status:307,headers:{location:new URL(input.pathname+input.search,env.STAGING_DEPLOYMENT_URL).href}});
    };
  t.mock.method(globalThis,'fetch',mockFetch);
  await assert.rejects(verifyStagingEntry(env,{
    fetch:mockFetch,
    sleep:async()=>{},
  }),/redirect/);
  assert(checked.includes('/'),'Homepage must be checked');
});

test('entry verification checks homepage queries and preserves accepted paths and queries',async t=>{
  const checked=[];
  const mockFetch=async url=>{const input=new URL(url);checked.push(input.pathname+input.search);return new Response(null,{status:307,headers:{location:new URL(input.pathname+input.search,env.STAGING_DEPLOYMENT_URL).href}});};
  t.mock.method(globalThis,'fetch',mockFetch);
  await verifyStagingEntry(env,{
    fetch:mockFetch,
    sleep:async()=>{},
  });
  assert(checked.includes('/'));
  assert(checked.includes('/?entry=check'));
  assert(checked.some(path=>path.startsWith('/auth/login?')));
  assert(checked.some(path=>path.startsWith('/auth/callback?')));
});
test('staging entry rejects production, other projects, aliases, lookalikes and credential-bearing URLs',()=>{
  for(const changed of [
    {VERCEL_PROJECT_ID:env.PRODUCTION_VERCEL_PROJECT_ID},
    {VERCEL_PROJECT_ID:'prj_other'},
    {STAGING_DEPLOYMENT_URL:'https://manch.vercel.app'},
    {STAGING_DEPLOYMENT_URL:'https://manch-staging.vercel.app'},
    {STAGING_DEPLOYMENT_URL:'https://manch-staging.evil.vercel.app'},
    {STAGING_DEPLOYMENT_URL:env.STAGING_DEPLOYMENT_URL+'/unreviewed-path'},
    {STAGING_DEPLOYMENT_URL:env.STAGING_DEPLOYMENT_URL+'?secret=bad'},
    {STAGING_DEPLOYMENT_URL:env.STAGING_DEPLOYMENT_URL.replace('https://','https://user:password@')},
  ])assert.throws(()=>createStagingEntryConfig({...env,...changed}));
});
