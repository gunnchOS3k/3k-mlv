import test from 'node:test';
import assert from 'node:assert/strict';
import { safeWorkspaceBase, createWaikeHubProgress } from '../../packages/shared/src/campus/waikeHubProgress.js';
const args={sectionId:'section',siteId:'site',actorId:'learner',document:{id:'w01',package_id:'real-package',source_path:'weeks/w01/lesson.md'},scrollOffset:125};
function receipt(mutation){return {receipt_id:'receipt',client_mutation_id:mutation.client_mutation_id,actor_id:'learner',site_id:'site',section_id:'section',entity_type:'lesson_progress',result:'ok',authoritative_revision:1,detail:{lesson_id:'w01',pack_id:'real-package'}};}
const json=body=>({ok:true,json:async()=>body});
test('workspace addresses reject credentials and executable/nonlocal insecure addresses',()=>{
 for(const v of ['javascript:alert(1)','http://example.com','https://u:password@example.com','https://example.com/?token=secret'])assert.throws(()=>safeWorkspaceBase(v));
 assert.equal(safeWorkspaceBase('http://127.0.0.1:3941/'),'http://127.0.0.1:3941');
});
test('bookmark retry retains mutation identity/snapshot without invented completion',async()=>{
 const calls=[];let offline=true;
 const client=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=> 'private',deviceId:'test',fetchImpl:async(url,init)=>{
  calls.push({url,init});if(url.endsWith('/leases'))return json({lease_id:'lease'});if(offline)throw Error('offline');const mutation=JSON.parse(init.body);return json({sync_status:'acknowledged',ack_durable:true,receipt:receipt(mutation)});
 }});
 let pending;try{await client.save(args);assert.fail();}catch(error){pending=error.pending;}
 assert.ok(pending.client_mutation_id);assert.equal(pending.payload.percent_complete,0);assert.equal(pending.payload.scroll_offset,125);
 offline=false;await client.save({...args,pending});const mutations=calls.filter(c=>c.url.endsWith('/mutations')).map(c=>JSON.parse(c.init.body));assert.deepEqual(mutations[0],mutations[1]);
});
test('lost response recovers actual697 raw receipt after durable commit',async()=>{
 let mutation;
 const client=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=> 'private',deviceId:'test',fetchImpl:async(url,init)=>{
  if(url.endsWith('/leases'))return json({lease_id:'lease'});if(url.endsWith('/mutations')){mutation=JSON.parse(init.body);throw Error('lost after commit');}return json(receipt(mutation));
 }});
 assert.equal((await client.save(args)).receipt.ack_durable,true);
});
test('another learner receipt never confirms current work',async()=>{
 let mutation;const client=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=> 'private',deviceId:'test',fetchImpl:async(url,init)=>{
  if(url.endsWith('/leases'))return json({lease_id:'lease'});if(url.endsWith('/mutations')){mutation=JSON.parse(init.body);throw Error('lost');}return json({...receipt(mutation),actor_id:'other'});
 }});await assert.rejects(client.save(args),/does not match/);
});
test('non-durable acknowledgement is never reported as saved',async()=>{
 const client=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=> 'private',deviceId:'test',fetchImpl:async(url)=>json(url.endsWith('/leases')?{lease_id:'lease'}:{sync_status:'acknowledged',ack_durable:false})});await assert.rejects(client.save(args),/not acknowledged/);
});
test('identity change during lease prevents sending old work under new bearer',async()=>{
 let token='owner',mutations=0;const client=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=>token,deviceId:'test',fetchImpl:async(url)=>{if(url.endsWith('/leases')){token='other';return json({lease_id:'lease'});}mutations++;return json({});}});
 await assert.rejects(client.save(args),/session changed/);assert.equal(mutations,0);
});
test('signed-out bookmark access sends no request',async()=>{
 let called=false;const client=createWaikeHubProgress({hubUrl:'http://localhost:3941',getToken:()=>null,deviceId:'test',fetchImpl:async()=>{called=true;}});await assert.rejects(client.pull('s'),/Sign in|session changed/);assert.equal(called,false);
});
