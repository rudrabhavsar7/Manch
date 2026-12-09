import { spawnSync } from 'node:child_process';
import pg from 'pg';
import { assertDisposableTestEnvironment } from '../tests/support/test-environment.ts';

assertDisposableTestEnvironment();
const pnpm=process.env.npm_execpath;
if(!pnpm) throw new Error('Run through pnpm');
function cli(args, expectFailure=false) {
  const result=spawnSync(process.execPath,[pnpm,'dlx','supabase@3.5.0',...args],{encoding:'utf8'});
  const output=result.stdout+result.stderr;
  if(expectFailure) {
    if(result.status===0 || !output.includes('P0 preflight')) throw new Error('Historical access preflight did not block upgrade');
  } else if(result.status!==0) throw new Error(`Local upgrade command failed: ${args[0]} ${args[1]}`);
  return result.stdout;
}
const status=JSON.parse(cli(['status','-o','json']).replace(/^\uFEFF/,''));
if(status.API_URL!=='http://127.0.0.1:54321' || new URL(status.DB_URL).port!=='54322') throw new Error('Refusing nonlocal upgrade test');
cli(['db','reset','--version','20261004173728','--yes']);
let db=new pg.Client({connectionString:status.DB_URL});
await db.connect();
await db.query(`
 insert into public.setlists(id,name,owner_id,privacy) values
 ('f1000000-0000-0000-0000-000000000001','Legacy private','00000000-0000-0000-0000-000000000001','private');
 insert into public.gigs(id,name,admin_id,setlist_id,pin,status) values
 ('f2000000-0000-0000-0000-000000000001','Ambiguous legacy','00000000-0000-0000-0000-000000000002','f1000000-0000-0000-0000-000000000001','9000','draft');
`);
await db.end();
cli(['db','push','--yes'],true);
db=new pg.Client({connectionString:status.DB_URL});await db.connect();
await db.query(`delete from public.gigs where id='f2000000-0000-0000-0000-000000000001';
 insert into public.setlist_shares(setlist_id,user_id,shared_by) values
 ('f1000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002');`);
await db.end();
cli(['db','push','--yes']);
db=new pg.Client({connectionString:status.DB_URL});await db.connect();
await db.query(`begin;set local role authenticated;set local request.jwt.claims='{"sub":"00000000-0000-0000-0000-000000000002","role":"authenticated"}';`);
const result=await db.query(`select id from public.setlists where id='f1000000-0000-0000-0000-000000000001'`);
await db.query('rollback');await db.end();
if(result.rowCount!==0) throw new Error('Historical invalid grant remained readable');
cli(['db','reset','--yes']);
console.log('PASS: historical cross-owner upgrade blocked; legacy invalid grant hidden; disposable fixtures restored');
