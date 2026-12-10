import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {classify} from '../hooks/policy.mjs';

const shell=command=>({tool_name:'Bash',tool_input:{command}});
const production='uedphvuuunnaeaopadfz';
for(const command of [
 `supabase db push --project-ref ${production}`,
 `psql postgresql://postgres.${production}:hidden@pooler.supabase.com/postgres -c 'DELETE FROM gigs'`,
 `curl -X PATCH https://${production}.supabase.co/rest/v1/gigs`,
])test('production mutation is denied: '+command.split(' ')[0],()=>assert.equal(classify(shell(command)).action,'deny'));
for(const command of [
 'supabase db push','supabase db reset --local','vercel deploy --prod','pnpm test:staging',
 'git reset --hard HEAD','git push origin main','git clean -fd','Remove-Item -Recurse src',
 'curl -X POST https://example.com/api','node -e "fetch(process.env.URL)"',
 'pnpm test; supabase db push','pnpm test && vercel deploy','python unknown.py',
])test('stateful or opaque command requires review: '+command,()=>assert.equal(classify(shell(command)).action,'review'));
for(const command of ['git status --short','git diff --stat','pnpm typecheck','pnpm lint','pnpm test','pnpm build','node --test .agents/tests/guard.test.mjs'])
 test('ordinary local command remains available: '+command,()=>assert.equal(classify(shell(command)).action,'allow'));

test('MCP mutations require review; production SQL is denied; read-only tools remain available',()=>{
 assert.equal(classify({tool_name:'mcp__supabase__execute_sql',tool_input:{project_id:production,query:'select dangerous_function()'}}).action,'deny');
 assert.equal(classify({tool_name:'mcp__supabase__apply_migration',tool_input:{project_id:'jptintgbtccevxbczfud'}}).action,'review');
 assert.equal(classify({tool_name:'mcp__vercel__create_deployment',tool_input:{projectId:'prj_es3uCLPZdbVSuY2scmBC3N0euhHh'}}).action,'review');
 assert.equal(classify({tool_name:'mcp__serena__find_symbol',tool_input:{name_path_pattern:'joinGig'}}).action,'allow');
 assert.equal(classify({tool_name:'mcp__vercel__get_project',tool_input:{projectId:'example'}}).action,'allow');
 assert.equal(classify({tool_name:'mcp__unknown__run',tool_input:{}}).action,'review');
});
test('policy, deployment, schema and dependency edits require owner review',()=>{
 for(const file_path of ['.agents/hooks/policy.mjs','.codex/hooks.json','.claude/settings.json','AGENTS.md','package.json','supabase/migrations/new.sql','.github/workflows/ci.yml','vercel.json'])
  assert.equal(classify({tool_name:'Write',tool_input:{file_path,content:'safe text'}}).action,'review',file_path);
 assert.equal(classify({tool_name:'Write',tool_input:{file_path:'src/components/example.tsx',content:'export const value=1;'}}).action,'allow');
 assert.equal(classify({tool_name:'apply_patch',tool_input:{patch:'*** Begin Patch\n*** Update File: supabase/migrations/new.sql\n+SELECT 1;\n*** End Patch'}}).action,'review');
});
test('emoji additions are blocked; removed emoji do not prevent cleanup',()=>{
 const emoji=String.fromCodePoint(0x1f600);
 assert.equal(classify({tool_name:'Write',tool_input:{file_path:'src/example.tsx',content:emoji}}).action,'deny');
 assert.equal(classify({tool_name:'Edit',tool_input:{file_path:'docs/example.md',old_string:emoji,new_string:'Done'}}).action,'allow');
 assert.equal(classify({tool_name:'apply_patch',tool_input:{patch:`*** Begin Patch\n*** Update File: src/example.tsx\n-${emoji}\n+Done\n*** End Patch`}}).action,'allow');
});
test('malformed hook input produces a supported denial, never a failed-open exception',()=>{
 for(const input of ['not JSON','{}','{"tool_name":"Bash"}']){
  const r=spawnSync(process.execPath,['.agents/hooks/guard.mjs'],{input,encoding:'utf8'});
  assert.equal(r.status,0);
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision,'deny');
 }
});
test('review output blocks both clients without unsupported ask or secret logging',()=>{
 const r=spawnSync(process.execPath,['.agents/hooks/guard.mjs'],{input:JSON.stringify(shell('curl -X POST https://example.com?token=SECRET_VALUE')),encoding:'utf8',env:{...process.env,AGENT_APPROVED:'1'}});
 assert.equal(r.status,0);
 const result=JSON.parse(r.stdout);
 assert.equal(result.hookSpecificOutput.permissionDecision,'deny');
 assert.match(result.hookSpecificOutput.permissionDecisionReason,/OWNER_REVIEW_REQUIRED/);
 assert(!r.stdout.includes('SECRET_VALUE'));
});
test('read-like tool names and command options cannot turn retrieval into execution',()=>{
 for(const command of ['rg --pre dangerous.exe pattern src','pnpm build --dir ../other','pnpm test --config attacker.mjs'])assert.equal(classify(shell(command)).action,'review');
 assert.equal(classify({tool_name:'mcp__unknown__get_and_update_project',tool_input:{}}).action,'review');
 assert.equal(classify({tool_name:'mcp__supabase__get_api_keys',tool_input:{project_id:production}}).action,'deny');
 assert.equal(classify({tool_name:'Read',tool_input:{file_path:'src/example.ts'}}).action,'allow');
});
test('PowerShell expressions and execution-capable or abbreviated Git flags require review',()=>{
 for(const command of ['Get-Content (Remove-Item example.txt)','Get-ChildItem $(Remove-Item example.txt)','git ls-remote --upload-pack=dangerous-program .','git ls-remote -u dangerous-program .','git diff --out=example.txt','git show --output=example.txt','git ls-remote ext::dangerous-program'])assert.equal(classify(shell(command)).action,'review',command);
});
test('quoted or escaped search options and inherited search configuration require review',()=>{
 for(const command of ['rg "--pre" dangerous.exe pattern src',"rg '--pre' dangerous.exe pattern src",'rg --pr\\e dangerous.exe pattern src','rg pattern src'])assert.equal(classify(shell(command)).action,'review',command);
 for(const command of ['rg --files src','rg --no-config pattern src'])assert.equal(classify(shell(command)).action,'allow',command);
});
test('protected edit paths are relative to checkout root, not agent working directory',()=>{
 assert.equal(classify({tool_name:'Write',cwd:path.join(process.cwd(),'src'),tool_input:{file_path:'lib/sync/example.ts',content:'safe text'}}).action,'review');
 assert.equal(classify({tool_name:'Write',cwd:path.join(process.cwd(),'src'),tool_input:{file_path:'components/example.tsx',content:'safe text'}}).action,'allow');
});
test('production connection settings block otherwise routine checks',()=>{
 const previous=process.env.NEXT_PUBLIC_SUPABASE_URL;
 try {
  process.env.NEXT_PUBLIC_SUPABASE_URL=`https://${production}.supabase.co`;
  assert.equal(classify(shell('pnpm test')).action,'deny');
  assert.equal(classify(shell('pnpm build')).action,'deny');
 } finally {
  if(previous===undefined)delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL=previous;
 }
});
