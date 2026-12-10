import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {classify} from './policy.mjs';

export function run(mode='pre') {
  if(mode==='session') {
    console.log(JSON.stringify({hookSpecificOutput:{hookEventName:'SessionStart',additionalContext:'Read AGENTS.md and docs/architecture.md in this checkout. Production DB writes are denied. Disruptive operations stop for owner review. No emoji in first-party text. Never bypass a blocked action. Shared configuration lives in .agents/.'}}));
    return;
  }
  let result;
  try {
    const raw=fs.readFileSync(0,'utf8');
    if(raw.length>2_000_000)throw new Error('oversized');
    result=classify(JSON.parse(raw));
  }catch{result={action:'deny',reason:'INVALID_HOOK_INPUT: operation blocked.'};}
  if(result.action!=='allow')console.log(JSON.stringify({hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'deny',permissionDecisionReason:result.reason}}));
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)run(process.argv.includes('--session')?'session':'pre');
