import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
const target=path.join(root,'.agents/skills'),link=path.join(root,'.claude/skills');
fs.mkdirSync(path.dirname(link),{recursive:true});
try {
  const current=fs.lstatSync(link);
  if(!current.isSymbolicLink() || fs.realpathSync(link)!==fs.realpathSync(target))throw new Error('Existing .claude/skills is not the canonical link; nothing replaced.');
}catch(error){
  if(error.code!=='ENOENT')throw error;
  fs.symlinkSync(process.platform==='win32'?target:'../.agents/skills',link,process.platform==='win32'?'junction':'dir');
}
console.log('Claude skills linked to .agents/skills. No Git settings, credentials or provider permissions changed.');
console.log('Review/trust hooks in your agent client before relying on them. See docs/operations/agent-safety.md.');
