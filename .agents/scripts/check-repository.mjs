import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {emojiLines} from '../hooks/emoji.mjs';
import {expectedAdapters} from './adapters.mjs';

export function checkRepository(root,{staged=false,adapters=true}={}) {
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:20_000_000});
  const names=git(...(staged?['diff','--cached','--name-only','--diff-filter=ACMR','-z']:['ls-files','--cached','--others','--exclude-standard','-z'])).split('\0').filter(Boolean);
  const issues=[];
  for(const name of new Set(names)) {
    if(name.startsWith('.agents/skills/'))continue;
    if(name.startsWith('.agent/') || name.startsWith('.claude/skills/')){issues.push(`${name}: duplicate agent assets; use .agents/`);continue;}
    if(!/\.(?:[cm]?js|jsx|tsx?|json|md|toml|ya?ml|css|html|svg|txt|ps1|sh)$/.test(name))continue;
    let content;
    try {content=staged?git('show',`:${name}`):fs.readFileSync(path.join(root,name),'utf8');}catch(error){if(!staged && error.code==='ENOENT')continue;throw error;}
    for(const line of emojiLines(content))issues.push(`${name}:${line}: emoji prohibited`);
  }
  if(adapters) {
    const mcp=staged?JSON.parse(git('show',':.agents/mcp_config.json')):undefined;
    for(const [name,expected] of Object.entries(expectedAdapters(root,{mcp}))){
      let actual;
      try {actual=staged?git('show',`:${name}`):fs.readFileSync(path.join(root,name),'utf8');}catch{issues.push(`${name}: missing discovery adapter`);continue;}
      if(actual.replaceAll('\r\n','\n')!==expected)issues.push(`${name}: adapter drift; run pnpm agents:sync`);
    }
  }
  return issues;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
  const issues=checkRepository(root,{staged:process.argv.includes('--staged')});
  if(issues.length){console.error(issues.join('\n'));process.exitCode=1;}
  else console.log('PASS agent configuration and no-emoji policy');
}
