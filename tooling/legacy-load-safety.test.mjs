import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';

test('legacy seeder has no embedded database credentials',()=>{
 const text=fs.readFileSync('scripts/load-test-seed.mjs','utf8');
 assert(!/postgres(?:ql)?:\/\/[^\s'"`]+:[^\s'"`]+@/.test(text),'Embedded database credential must be removed');
});
for(const database of ['', 'postgresql://postgres:placeholder@db.uedphvuuunnaeaopadfz.supabase.co:5432/postgres','postgresql://postgres:placeholder@db.jptintgbtccevxbczfud.supabase.co:5432/postgres','postgresql://postgres:placeholder@localhost:54322/postgres?host=db.example.invalid&port=5432']){
 test('legacy import rejects unset or hosted DB before any connection',()=>{
  const result=spawnSync(process.execPath,['--input-type=module','-e',"import('./scripts/load-test-seed.mjs')"],{env:{...process.env,DATABASE_URL:database,MANCH_E2E_RESET:'local-disposable'},encoding:'utf8'});
  assert.notEqual(result.status,0,'Unsafe legacy configuration was accepted');
  assert.match(result.stderr,/disposable local/i);
 });
}
