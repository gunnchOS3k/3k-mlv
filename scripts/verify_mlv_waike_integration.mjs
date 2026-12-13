#!/usr/bin/env node
/** Actual loopback Hub + existing MLV frontend; no installed/deployed service. */
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { waikeSourceBinding, WAIKE_LEGACY_CURRICULUM_PIN, WAIKE_PARTITION_CURRICULUM_PIN } from '../packages/shared/src/campus/waikeSourceBinding.js';
const root=process.cwd();
const browserScript=process.env.MLV_WAIKE_CHECK==='world-input'
  ? 'scripts/run_mlv_waike_world_input_chrome.mjs' : 'scripts/run_mlv_waike_integration_chrome.mjs';
const hubFixture=resolve('artifacts/mlv-waike-integration-20261116/local_hub.py');
const platform=process.env.MLV_WAIKE_PLATFORM_ROOT,curriculum=process.env.MLV_WAIKE_CURRICULUM_ROOT,python=process.env.MLV_WAIKE_PYTHON;
if(!platform||!curriculum||!python)throw Error('Explicit preserved WAIKE source, curriculum and existing Python paths required');
const pin=(p)=>execFileSync('git',['-C',p,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
const coursePin=pin(curriculum);
waikeSourceBinding(platform,coursePin);
if(![WAIKE_LEGACY_CURRICULUM_PIN,WAIKE_PARTITION_CURRICULUM_PIN].includes(coursePin))throw Error('Curriculum pin mismatch');
const out=mkdtempSync(resolve('artifacts/mlv-waike-pinned-'));
const scratch=mkdtempSync(join(tmpdir(),'mlv-waike-local-'));const configPath=join(scratch,'private-config.json');
const configuration={site:'mlv-local-integration',password:randomBytes(24).toString('hex'),adminPassword:randomBytes(24).toString('hex'),caseKey:randomBytes(48).toString('hex'),hubPort:3941,hostPort:3942,webPort:3943,curriculumRoot:curriculum,curriculumCommit:coursePin,bindingsPath:join(scratch,'bindings.json')};
writeFileSync(configPath,JSON.stringify(configuration),{mode:0o600});
const env={...process.env,MLV_INTEGRATION_CONFIG:configPath,MLV_WAIKE_EVIDENCE_DIR:out,WAIKE_HUB_DB:join(scratch,'hub.sqlite3'),WAIKE_ROOT:curriculum,WAIKE_REFURB_CURRICULUM_COMMIT:configuration.curriculumCommit,WAIKE_REFURB_CASE_KEY:configuration.caseKey,WAIKE_ENV:'local',GUNNCHAI_ROOT:join(scratch,'unconfigured-ai'),PYTHONDONTWRITEBYTECODE:'1',PYTHONPATH:`${platform}/services/hub:${curriculum}/src`,WAIKE_PIXEL_WEB_CLIENT:'true',WAIKE_PIXEL_PILOT_ORIGINS:'http://127.0.0.1:3943',MLV_LOCAL_LEARNING_STORE_DIR:join(scratch,'mlv-legacy-store'),MLV_LOCAL_LEARNING_PORT:'3942',MLV_WAIKE_OPS_ROOT:curriculum,MLV_WAIKE_HUB_URL:'http://127.0.0.1:3941',MLV_WAIKE_CURRICULUM_ROOT:curriculum,MLV_WAIKE_CURRICULUM_COMMIT:configuration.curriculumCommit,MLV_WAIKE_SECTION_BINDINGS:configuration.bindingsPath,MLV_WAIKE_WORKSPACE_ORIGINS:'http://127.0.0.1:3943',VITE_WAIKE_HUB_URL:'http://127.0.0.1:3941',VITE_LOCAL_MLV_LEARNING_URL:'http://127.0.0.1:3942',VITE_MLV_WEB_PORT:'3943',VITE_SUPABASE_URL:'',VITE_SUPABASE_ANON_KEY:''};
for(const key of ['WAIKE_FIXTURE_AUTH','WAIKE_SEED_TEST_FIXTURES','WAIKE_PIXEL_PILOT','WAIKE_ALLOW_FAKE_AI','GUNNCHAI_PROVIDER','OPENAI_API_KEY','ANTHROPIC_API_KEY','GUNNCHAI_API_KEY','VITE_WAIKE_MOCK_HUB'])delete env[key];
const jobs=[];
function start(name,command,args,cwd=root){const log=createWriteStream(join(out,name+'.log'));const child=spawn(command,args,{cwd,env,stdio:['ignore','pipe','pipe']});child.stdout.pipe(log);child.stderr.pipe(log);jobs.push({name,child,log});return child;}
async function ready(url,child){for(let n=0;n<100;n++){if(child.exitCode!==null)throw Error('Local job exited before ready: '+url);try{const r=await fetch(url);if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Local service startup timeout: '+url);}
async function stop(job){if(job.exitCode!==null||job.signalCode!==null)return;job.kill('SIGTERM');await new Promise(resolve=>{job.once('exit',resolve);setTimeout(()=>{job.kill('SIGKILL');resolve();},5000).unref();});}
let success=false;
try{
 const hub=start('actual-hub',python,['-B',hubFixture]);await ready('http://127.0.0.1:3941/healthz',hub);
 const host=start('content-host',process.execPath,['scripts/run-local-mlv-learning-session.mjs']);await ready('http://127.0.0.1:3942/health',host);
 const web=start('actual-web',join(root,'apps/mlv-web/node_modules/.bin/vite'),['--host','127.0.0.1','--port','3943','--strictPort'],join(root,'apps/mlv-web'));await ready('http://127.0.0.1:3943/',web);
 writeFileSync(join(out,'local-runtime-environment.json'),JSON.stringify({platform:pin(platform),curriculum:pin(curriculum),mlv:pin(root),hub:'http://127.0.0.1:3941',contentHost:'http://127.0.0.1:3942',web:'http://127.0.0.1:3943',disposable:true,normalPasswordAuth:true,fixtureSeeding:false,provider:'default/unavailable; no paid inference configured',privateConfigRetainedAt:configPath,publicLiveAccepted:false,hostedPreview:false,physicalDevice:false},null,2)+'\n');
 let activeHub = hub;
 const browser=spawn(process.execPath,[browserScript],{cwd:root,env,stdio:['ignore','inherit','inherit','ipc']});
 browser.on('message', async message => {
  try {
   if(message.command === 'stop-hub') await stop(activeHub);
   else if(message.command === 'start-hub') { activeHub = start('actual-hub-restarted',python,['-B',hubFixture]); await ready('http://127.0.0.1:3941/healthz',activeHub); }
   else throw Error('Unknown runtime control');
   browser.send({id:message.id,ok:true});
  } catch(error) { browser.send({id:message.id,ok:false,error:String(error)}); }
 });
 const code=await new Promise(resolve=>browser.once('exit',resolve));if(code!==0)throw Error('Ordinary MLV/WAIKE browser verification failed');success=true;
}finally{for(const job of jobs.reverse()){await stop(job.child);job.log.end();}writeFileSync(join(out,'owned-jobs-exited.json'),JSON.stringify(jobs.map(job=>({name:job.name,pid:job.child.pid,exitCode:job.child.exitCode,signalCode:job.child.signalCode})),null,2));console.log(JSON.stringify({actualLocalRuntime:success,evidenceDir:out,allOwnedJobsStopped:true,publicLiveAccepted:false,hostedPreview:false,physicalDevice:false}));}
