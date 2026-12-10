import fs from 'node:fs';
import path from 'node:path';

const policy=JSON.parse(fs.readFileSync(new URL('../policies/safety.json',import.meta.url),'utf8'));
const connectionKey=/^(?:(?:NEXT_PUBLIC_|STAGING_)?SUPABASE_(?:URL|DB_URL|SERVICE_ROLE_KEY|ANON_KEY|PUBLISHABLE_KEY|SECRET_KEY)|DATABASE_URL)$/;
function productionValue(value) {
  if(typeof value!=='string')return false;
  if(value.includes(policy.productionSupabaseRef))return true;
  try{return JSON.parse(Buffer.from(value.split('.')[1],'base64url').toString()).ref===policy.productionSupabaseRef;}catch{return false;}
}
export function hasProductionConfiguration(root,env=process.env) {
  if(Object.entries(env).some(([key,value])=>connectionKey.test(key) && productionValue(value)))return true;
  for(const name of fs.readdirSync(root)) {
    if(!/^\.env(?:\.[\w-]+)*$/.test(name) || /\.(?:example|sample|template)$/.test(name))continue;
    for(const line of fs.readFileSync(path.join(root,name),'utf8').split(/\r?\n/)) {
      const match=line.match(/^\s*(?:export\s+)?([\w]+)\s*=\s*(.*?)\s*$/);
      if(!match || !connectionKey.test(match[1]))continue;
      const value=match[2].replace(/^["']|["']$/g,'');
      if(productionValue(value))return true;
    }
  }
  return false;
}
