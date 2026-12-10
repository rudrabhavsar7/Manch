import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {emojiLines} from '../hooks/emoji.mjs';
import {checkRepository} from '../scripts/check-repository.mjs';
import {syncAdapters,expectedAdapters} from '../scripts/adapters.mjs';
import {spawnSync} from 'node:child_process';
import {hasProductionConfiguration} from '../hooks/environment.mjs';
import {classify} from '../hooks/policy.mjs';

test('detects presentation, flags, selectors and escaped runtime emoji without banning legal marks',()=>{
 const slash=String.fromCharCode(92);
 for(const text of [String.fromCodePoint(0x1f600),String.fromCodePoint(0x1f1ee,0x1f1f3),'1'+String.fromCodePoint(0xfe0f,0x20e3),slash+'u{1f600}',slash+'uD83D'+slash+'uDE00'])assert.deepEqual(emojiLines(text),[1]);
 assert.deepEqual(emojiLines('Ordinary text '+String.fromCodePoint(0xa9,0xae,0x2122)),[]);
});
test('pre-commit checks the staged version, not an unstaged repair',()=>{
 const root=mkdtempSync(path.join(tmpdir(),'manch-guard-test-'));
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'});
 try {
  git('init','--quiet');
  writeFileSync(path.join(root,'example.ts'),String.fromCodePoint(0x1f600));git('add','example.ts');
  writeFileSync(path.join(root,'example.ts'),'repaired but unstaged');
  assert(checkRepository(root,{staged:true,adapters:false}).some(issue=>issue.includes('example.ts:1')));
  git('add','example.ts');
  assert.deepEqual(checkRepository(root,{staged:true,adapters:false}),[]);
 } finally {assert.equal(path.dirname(path.resolve(root)),path.resolve(tmpdir()));assert(path.basename(root).startsWith('manch-guard-test-'));rmSync(root,{recursive:true,force:true});}
});
test('adapter verification uses staged canonical configuration',()=>{
 const root=mkdtempSync(path.join(tmpdir(),'manch-guard-test-'));
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'});
 try {
  git('init','--quiet');mkdirSync(path.join(root,'.agents'));
  const file=path.join(root,'.agents/mcp_config.json'),original=JSON.stringify({mcpServers:{}});
  writeFileSync(file,original);syncAdapters(root);git('add','.');
  writeFileSync(file,JSON.stringify({mcpServers:{unexpected:{command:'not-executed'}}}));git('add','.agents/mcp_config.json');
  writeFileSync(file,original);
  assert(checkRepository(root,{staged:true}).some(issue=>issue.includes('adapter drift')));
 } finally {assert.equal(path.dirname(path.resolve(root)),path.resolve(tmpdir()));assert(path.basename(root).startsWith('manch-guard-test-'));rmSync(root,{recursive:true,force:true});}
});
test('actual generated hook runs from a subdirectory and denies a missing guard',()=>{
 const adapters=expectedAdapters(process.cwd());
 const command=JSON.parse(adapters['.codex/hooks.json']).hooks.PreToolUse[0].hooks[0].command;
 const invoke=cwd=>spawnSync(process.platform==='win32'?'powershell.exe':'/bin/sh',process.platform==='win32'?['-NoProfile','-NonInteractive','-Command',command]:['-c',command],{cwd,input:JSON.stringify({tool_name:'Bash',tool_input:{command:'supabase db push'}}),encoding:'utf8',timeout:10000});
 let result=invoke(path.join(process.cwd(),'src'));
 assert.equal(result.status,0,result.stderr);
 assert.match(JSON.parse(result.stdout).hookSpecificOutput.permissionDecisionReason,/OWNER_REVIEW_REQUIRED/);
 const root=mkdtempSync(path.join(tmpdir(),'manch-guard-test-'));
 try {
  execFileSync('git',['init','--quiet'],{cwd:root});result=invoke(root);
  assert.equal(result.status,0,result.stderr);
  assert.match(JSON.parse(result.stdout).hookSpecificOutput.permissionDecisionReason,/GUARD_UNAVAILABLE/);
 } finally {assert.equal(path.dirname(path.resolve(root)),path.resolve(tmpdir()));assert(path.basename(root).startsWith('manch-guard-test-'));rmSync(root,{recursive:true,force:true});}
});
test('local execution rejects production connection configuration, including env files',()=>{
 const root=mkdtempSync(path.join(tmpdir(),'manch-guard-test-'));
 const ref='uedphvuuunnaeaopadfz';
 try {
  assert.equal(hasProductionConfiguration(root,{NEXT_PUBLIC_SUPABASE_URL:`https://${ref}.supabase.co`}),true);
  assert.equal(hasProductionConfiguration(root,{PRODUCTION_SUPABASE_PROJECT_REF:ref,NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:54321'}),false);
  writeFileSync(path.join(root,'.env.local'),`NEXT_PUBLIC_SUPABASE_URL="https://${ref}.supabase.co"`);
  assert.equal(hasProductionConfiguration(root,{}),true);
  assert.equal(classify({tool_name:'exec_command',tool_input:{cmd:'pnpm build',workdir:root}}).action,'review');
  writeFileSync(path.join(root,'.env.local'),'NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321');
  assert.equal(hasProductionConfiguration(root,{}),false);
 } finally {assert.equal(path.dirname(path.resolve(root)),path.resolve(tmpdir()));assert(path.basename(root).startsWith('manch-guard-test-'));rmSync(root,{recursive:true,force:true});}
});
