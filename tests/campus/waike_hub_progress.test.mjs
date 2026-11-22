import test from 'node:test';
import assert from 'node:assert/strict';
import { safeWorkspaceBase, createWaikeHubProgress } from '../../packages/shared/src/campus/waikeHubProgress.js';
const args={sectionId:'section',siteId:'site',actorId:'learner',document:{id:'w01',package_id:'real-package',source_path:'weeks/w01/lesson.md'},scrollOffset:125};
function receipt(mutation){return {receipt_id:'receipt',client_mutation_id:mutation.client_mutation_id,actor_id:'learner',site_id:'site',section_id:'section',entity_type:'lesson_progress',result:'ok',authoritative_revision:1,detail:{lesson_id:'w01',pack_id:'real-package'}};}
const json=body=>({ok:true,json:async()=>body});
const lease={lease_id:'lease',user_id:'learner',site_id:'site',section_id:'section',device_id:'test'};
test('workspace addresses reject credentials and executable/nonlocal insecure addresses',()=>{
 for(const v of ['javascript:alert(1)','http://example.com','https://u:password@example.com','https://example.com/?token=secret'])assert.throws(()=>safeWorkspaceBase(v));
 assert.equal(safeWorkspaceBase('http://127.0.0.1:3941/'),'http://127.0.0.1:3941');
});
test('bookmark retry retains mutation identity/snapshot without invented completion',async()=>{
 const calls=[];let offline=true;
 const client=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=> 'private',deviceId:'test',fetchImpl:async(url,init)=>{
  calls.push({url,init});if(url.endsWith('/leases'))return json(lease);if(offline)throw Error('offline');const mutation=JSON.parse(init.body);return json({sync_status:'acknowledged',ack_durable:true,receipt:receipt(mutation)});
 }});
 let pending;try{await client.save(args);assert.fail();}catch(error){pending=error.pending;}
 assert.ok(pending.mutation.client_mutation_id);assert.equal('percent_complete' in pending.mutation.payload,false);assert.equal(pending.mutation.payload.scroll_offset,125);
 offline=false;await client.save({...args,pending});const mutations=calls.filter(c=>c.url.endsWith('/mutations')).map(c=>JSON.parse(c.init.body));assert.deepEqual(mutations[0],mutations[1]);
});
test('lost response recovers actual697 raw receipt after durable commit',async()=>{
 let mutation;
 const client=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=> 'private',deviceId:'test',fetchImpl:async(url,init)=>{
  if(url.endsWith('/leases'))return json(lease);if(url.endsWith('/mutations')){mutation=JSON.parse(init.body);throw Error('lost after commit');}return json(receipt(mutation));
 }});
 assert.equal((await client.save(args)).receipt.ack_durable,true);
});
test('another learner receipt never confirms current work',async()=>{
 let mutation;const client=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=> 'private',deviceId:'test',fetchImpl:async(url,init)=>{
  if(url.endsWith('/leases'))return json(lease);if(url.endsWith('/mutations')){mutation=JSON.parse(init.body);throw Error('lost');}return json({...receipt(mutation),actor_id:'other'});
 }});await assert.rejects(client.save(args),/does not match/);
});
test('non-durable acknowledgement is never reported as saved',async()=>{
 const client=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=> 'private',deviceId:'test',fetchImpl:async(url)=>json(url.endsWith('/leases')?lease:{sync_status:'acknowledged',ack_durable:false})});await assert.rejects(client.save(args),/not acknowledged/);
});
test('identity change during lease prevents sending old work under new bearer',async()=>{
 let token='owner',mutations=0;const client=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=>token,deviceId:'test',fetchImpl:async(url)=>{if(url.endsWith('/leases')){token='other';return json(lease);}mutations++;return json({});}});
 await assert.rejects(client.save(args),/session changed/);assert.equal(mutations,0);
});
test('signed-out bookmark access sends no request',async()=>{
 let called=false;const client=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=>null,deviceId:'test',fetchImpl:async()=>{called=true;}});await assert.rejects(client.pull('s'),/Sign in|session changed/);assert.equal(called,false);
});

test('failed bookmark stays with its original learner, device and Hub before any retry request', async () => {
 const sent=[];
 let token='learner-original',available=false;
 const create=(deviceId='test',hubUrl='http://localhost:3941')=>createWaikeHubProgress({
  hubUrl,deviceId,getToken:()=>token,fetchImpl:async(url,init)=>{
   sent.push({path:new URL(url).pathname,body:init.body});
   if(url.endsWith('/leases'))return json(lease);
   if(!available)throw Error('offline');
   const mutation=JSON.parse(init.body);
   return json({sync_status:'acknowledged',ack_durable:true,receipt:receipt(mutation)});
  }
 });
 const progress=create();
 let pending;
 await assert.rejects(progress.save(args),error=>{pending=error.pending;return Boolean(pending);});
 const before=sent.length;
 token='peer-same-device';
 await assert.rejects(progress.save({...args,actorId:'peer',pending}),/different learner/);
 token='learner-new-session';
 await assert.rejects(create('different-device').save({...args,pending}),/different learner/);
 await assert.rejects(create('test','http://127.0.0.1:3941').save({...args,pending}),/different learner/);
 await assert.rejects(progress.save({...args,siteId:'another-site',pending}),/different learner/);
 await assert.rejects(progress.save({...args,sectionId:'another-section',pending}),/different learner/);
 assert.equal(sent.length,before);
 available=true;
 assert.equal((await progress.save({...args,pending})).receipt.ack_durable,true);
 const mutations=sent.filter(row=>row.path.endsWith('/mutations')).map(row=>JSON.parse(row.body));
 assert.deepEqual(mutations,[pending.mutation,pending.mutation]);
 assert.equal('actorId' in mutations[1],false);
});

test('a mismatched lease never reaches the mutation endpoint', async () => {
 const requested=[];
 const progress=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=>'learner',
  deviceId:'test',fetchImpl:async(url)=>{
   requested.push(new URL(url).pathname);
   return json({...lease,user_id:'peer'});
  },
 });
 await assert.rejects(progress.save(args),/lease does not match/);
 assert.deepEqual(requested,['/api/v1/sync/leases']);
});
