import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

export function expectedAdapters(root,{mcp}={}) {
  mcp??=JSON.parse(fs.readFileSync(path.join(root,'.agents/mcp_config.json'),'utf8'));
  // Resolve from the active checkout, including when an agent starts in a subdirectory.
  // Missing/broken policy must produce a supported denial rather than fail open.
  const denial="process.stdout.write(JSON.stringify({hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'deny',permissionDecisionReason:'GUARD_UNAVAILABLE: stop for owner review.'}}))";
  const bootstrap=mode=>`node -e "try{const root=require('node:child_process').execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();import(require('node:url').pathToFileURL(require('node:path').join(root,'.agents/hooks/guard.mjs')).href).then(m=>m.run('${mode}')).catch(()=>{${denial}})}catch{${denial}}"`;
  const hooks={
    SessionStart:[{hooks:[{type:'command',command:bootstrap('session'),timeout:10}]}],
    PreToolUse:[{matcher:'.*',hooks:[{type:'command',command:bootstrap('pre'),timeout:10}]}],
  };
  const json=value=>JSON.stringify(value,null,2)+'\n';
  return {
    '.codex/hooks.json':json({description:'Generated adapter; shared implementation is .agents/hooks/.',hooks}),
    '.claude/settings.json':json({hooks}),
    '.mcp.json':json(mcp),
    'mcp_config.json':json(mcp),
    '.cursor/mcp.json':json(mcp),
    '.vscode/mcp.json':json({servers:Object.fromEntries(Object.entries(mcp.mcpServers).map(([name,server])=>[name,{type:'stdio',...server}]))}),
  };
}
export function syncAdapters(root) {
  for(const [name,content] of Object.entries(expectedAdapters(root))){
    const destination=path.join(root,name);fs.mkdirSync(path.dirname(destination),{recursive:true});fs.writeFileSync(destination,content);
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  syncAdapters(execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim());
  console.log('Agent discovery adapters synchronized from .agents/. Hook trust is still required.');
}
