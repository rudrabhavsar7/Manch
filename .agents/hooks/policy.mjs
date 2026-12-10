import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {emojiLines} from './emoji.mjs';
import {hasProductionConfiguration} from './environment.mjs';

const policy=JSON.parse(fs.readFileSync(new URL('../policies/safety.json',import.meta.url),'utf8'));
const root=fs.realpathSync(fileURLToPath(new URL('../../',import.meta.url)));
const decision=(action,reason)=>({action,reason});
const review=()=>decision('review','OWNER_REVIEW_REQUIRED: stop and present target, operation, impact, verification and rollback. Do not retry through another tool.');
const deny=reason=>decision('deny',reason);
const allow=()=>decision('allow','Normal client permissions still apply.');
const protectedPath=/(^|\/)(?:\.agents|\.codex|\.claude|\.git|\.github|supabase)(\/|$)|(^|\/)(?:AGENTS\.md|CLAUDE\.md|package\.json|pnpm-lock\.yaml|vercel\.json|next\.config\.[^/]+|\.gitattributes|\.mcp\.json|\.env[^/]*|mcp_config\.json)$|(^|\/)src\/(?:lib\/(?:supabase|sync)|app\/api)(\/|$)/i;

function resolveTarget(file,cwd) {
  let current=path.resolve(cwd,file);const missing=[];
  while(!fs.existsSync(current)){
    const parent=path.dirname(current);if(parent===current)break;
    missing.unshift(path.basename(current));current=parent;
  }
  return path.join(fs.realpathSync(current),...missing);
}

function readOnlyGit(command) {
  const args=command.split(/\s+/);
  if(args.shift()!=='git')return false;
  const operation=args.shift();
  const flags={
    status:/^(?:--short|--branch|--porcelain(?:=v[12])?|--untracked-files=(?:no|normal|all))$/,
    diff:/^(?:--stat|--check|--cached|--staged|--name-only|--name-status|--numstat|--no-ext-diff|--no-textconv)$/,
    log:/^(?:--oneline|--decorate|--no-decorate|--no-patch|-\d+)$/,
    show:/^(?:--stat|--name-only|--no-patch|--no-ext-diff|--no-textconv)$/,
    'ls-files':/^(?:--cached|--others|--exclude-standard|--stage|-z)$/,
    'ls-tree':/^(?:--name-only|-d|-r|-z)$/,
    'rev-parse':/^(?:--show-toplevel|--show-prefix|--git-dir|--git-common-dir|--show-superproject-working-tree)$/,
    'ls-remote':/^(?:--heads|--tags|--exit-code)$/,
  };
  if(!flags[operation])return false;
  return args.every(arg=>arg.startsWith('-')?flags[operation].test(arg):/^[\w./:@~^]+$/.test(arg) && !arg.includes('::'));
}

function editDecision(input,cwd) {
  const patch=input.patch ?? input.command;
  const patchText=typeof patch==='string'?patch:'';
  const paths=input.file_path || input.path ? [input.file_path||input.path] : [...patchText.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)].map(match=>match[1].trim());
  if(!paths.length)return review();
  const text=input.new_string ?? input.content ?? patchText.split(/\r?\n/).filter(line=>line.startsWith('+') && !line.startsWith('+++')).map(line=>line.slice(1)).join('\n');
  if(typeof text==='string' && emojiLines(text).length)return deny('NO_EMOJI: replace emoji with words or SVG icons.');
  for(const file of paths) {
    if(typeof file!=='string')return review();
    let resolved;try{resolved=resolveTarget(file,cwd);}catch{return review();}
    const relative=path.relative(root,resolved).replaceAll('\\','/');
    if(relative.startsWith('../') || path.isAbsolute(relative) || protectedPath.test(relative))return review();
  }
  return allow();
}

export function classify(event) {
  if(!event || typeof event.tool_name!=='string' || event.tool_input==null)return deny('INVALID_HOOK_INPUT: operation blocked.');
  const tool=event.tool_name;
  const input=typeof event.tool_input==='string'?{patch:event.tool_input}:event.tool_input;
  if(!input || typeof input!=='object' || Array.isArray(input))return deny('INVALID_HOOK_INPUT: operation blocked.');
  if(/(?:^|[.__])(?:apply_patch|Edit|Write|write_file|edit_file|replace_symbol_body|insert_after_symbol|insert_before_symbol|rename_symbol|safe_delete_symbol)$/i.test(tool))return editDecision(input,event.cwd||process.cwd());
  if(/(?:^|[.__])write_stdin$/i.test(tool))return input.chars?review():allow();
  if(/^(?:Bash|PowerShell|shell|exec_command)$|(?:[.__])exec_command$/i.test(tool)) {
    const command=input.command ?? input.cmd;
    if(typeof command!=='string' || !command.trim())return deny('INVALID_SHELL_INPUT: operation blocked.');
    const text=command.trim();
    // Composite shell programs, substitutions and redirections need review.
    const composite=/[;&|><(){}\r\n`$]/.test(text);
    const readOnly=readOnlyGit(text);
    if(!composite && readOnly)return allow();
    if(text.includes(policy.productionSupabaseRef) || text.includes(policy.productionVercelProject) || /\.env\.production|SUPABASE_PRODUCTION/i.test(text))return deny('PRODUCTION_TARGET: agent production mutations and opaque production commands are prohibited. Use a separate protected operator workflow.');
    if(composite)return review();
    if(/^(?:pnpm|node) /.test(text)) {
      try{
        const execution=resolveTarget(input.workdir||input.cwd||event.cwd||process.cwd(),event.cwd||process.cwd());
        const relative=path.relative(root,execution);
        if(relative.startsWith('..') || path.isAbsolute(relative))return review();
        let project=execution;
        while(project!==root && !fs.existsSync(path.join(project,'package.json')))project=path.dirname(project);
        if(project!==root)return review();
        if(hasProductionConfiguration(root,{...process.env,...input.env}))return deny('PRODUCTION_CONFIGURATION: local execution blocked. Use isolated local or staging connection settings.');
      }
      catch{return deny('UNVERIFIED_CONFIGURATION: local execution blocked for owner review.');}
    }
    if(/^pnpm (?:test|typecheck|lint|build|test:agents|agents:check)$/.test(text))return allow();
    if(/^node --test (?:\.agents\/tests\/[\w.*-]+\.mjs\s*)+$/.test(text))return allow();
    if(/^node \.agents\/scripts\/check-repository\.mjs(?: --staged)?$/.test(text))return allow();
    if(/^rg --files(?: [\w.][\w./-]*)*$/.test(text))return allow();
    if(/^rg --no-config(?:\s|$)/.test(text) && !/["'\\]/.test(text) && !/--pre(?:\s|=|-)|--hostname-bin/i.test(text))return allow();
    if(/^(?:pwd|Get-Location|Get-Content|Get-ChildItem|Get-Item)(?:\s|$)/i.test(text))return allow();
    return review();
  }
  // Read-only retrieval remains usable; generic SQL and unknown MCP calls do not.
  if(/^(?:Read|Glob|Grep)$/.test(tool))return allow();
  const name=tool.split('__').at(-1);
  const serena=/serena/i.test(tool) && /^(?:find_symbol|find_referencing_symbols|get_symbols_overview|list_dir|search_for_pattern|read_memory|list_memories|initial_instructions|check_onboarding_performed)$/.test(name);
  const vercel=/vercel/i.test(tool) && /(?:^|vercel_)(?:get_project|list_projects|list_deployments|get_deployment|get_deployment_build_logs|get_runtime_logs|get_team)$/.test(name);
  const supabase=/supabase/i.test(tool) && /^(?:list_projects|get_project|get_logs|get_advisors|list_tables|list_migrations|list_extensions)$/.test(name);
  const readOnly=serena || vercel || supabase;
  if(readOnly)return allow();
  const data=JSON.stringify(input);
  if(data.includes(policy.productionSupabaseRef) || data.includes(policy.productionVercelProject))return deny('PRODUCTION_TARGET: production administrative calls require a separate protected operator workflow.');
  return review();
}
