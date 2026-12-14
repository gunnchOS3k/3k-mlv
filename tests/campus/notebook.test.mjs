import test from 'node:test';
import assert from 'node:assert/strict';
import { openJourney, openNotebook } from '../../apps/mlv-web/src/campus/campusNotebook.mjs';
import { createGhanaOfflineRoomJourney as create, advanceGhanaOfflineRoomJourney as play } from '../../packages/shared/src/campus/ghanaOfflineRoomJourney.js';
const setup=()=>{
  const map=new Map([['mlv.ghana.offline_room.journey.v1','legacy']]);
  const store={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
  return {map,store,open:(id='a',key='ghana')=>openJourney(id,key,create,play,null,store)};
};
test('account, campus and unassigned legacy records are separate',()=>{
  const {map,open}=setup();
  assert.equal(open().saveDraft('local draft'),'');
  assert.equal(open().draft(),'local draft');
  assert.equal(open('b').draft(),'');
  assert.equal(open('a','other').draft(),'');
  assert.equal(map.get('mlv.ghana.offline_room.journey.v1'),'legacy');
  const [key,raw]=[...map][1];
  map.set(key,raw.replace('"owner":"a"','"owner":"b"'));
  assert.equal(open().draft(),'');
  assert.ok(open().error());
  assert.ok(open().saveDraft('overwrite'));
});
test('real Ghana task order and private portfolio survive reload without grade authority',()=>{
  const {open}=setup();
  const steps=['cache_lesson','resume_cached','prepare_portfolio','regional_exchange','save_and_return'];
  for(const [i,step] of steps.entries()) {
    const run=open();
    assert.deepEqual(run.current().completed_step_ids,steps.slice(0,i));
    if(i===3) assert.equal(run.record(step,'confirmed deployment at a real facility').ok,false);
    assert.ok(run.record(step,'Fictional arts directory for a planning route only').ok);
  }
  assert.equal(open().current().returned_home,true);
  assert.equal(open().current().grade,undefined);
  assert.equal(open().current().learner_id,'a');
  assert.deepEqual(open('b').current().completed_step_ids,[]);
});
test('quota, malformed replay, stale writes and reset cannot silently destroy prior answers',()=>{
  const {open,store,map}=setup();
  const old=open(), current=open();
  assert.equal(current.saveDraft('draft'),'');
  assert.ok(old.reset());
  assert.equal(open().draft(),'draft');
  store.setItem=()=>{throw Error('quota')};
  assert.equal(current.record('cache_lesson','Fictional lookup table').ok,false);
  assert.deepEqual(current.current().completed_step_ids,[]);
  assert.equal(open().draft(),'draft');
  const key=[...map.keys()][1];
  const bad=JSON.parse(map.get(key));
  bad.data.events=[{id:'save_and_return',answer:'ok',at:new Date().toISOString()}];
  map.set(key,JSON.stringify(bad));
  assert.ok(open().error());
  assert.equal(open().draft(),'');
  assert.throws(()=>openNotebook('', 'ghana',store));
});

import * as campus from '../../packages/shared/src/campus/index.js';
const journeys=[
  ['GaryPilot','GARY_PILOT',[
    'A test tablet needs help finding the local learning kit.',
    'Drew the lab network before comparing the locations of the access points.',
    'Private portfolio entry showing how I simplified the access guide.',
    'For the showcase I would explain the easier page navigation.',
    'The schematic planning twin only shows the repair lab layout as a design concept.',
    'A gallery poster explains our fictional tablet support example.',
    'OK','OK'
  ]],
  ['GeelongDesignBuild','GEELONG_DB',[
    'Shell snapshot, RONE 2021 reconstruction, JWA proposal and campus planning concept stay separate.',
    'The critique of this unbuilt proposal highlights a narrow corner near the prototype space.',
    'The revised proposal moves the workbench to leave a clear route around the prototype.',
    'The private portfolio includes a diagram, critique and the revised route.',
    'OK'
  ]],
  ['GermanyApprenticeship','GERMANY_APPRENTICE',[
    'A simulated mechatronics cart lights up when a switch changes state.',
    'Documented a checklist of sensor labels and expected lights for the worksheet.',
    'The digital twin response time is synthetic industrial cyber coursework not cert.',
    'Improvement replaces hard-to-read labels with numbers for each light.',
    'The private presentation compares the build notes with our simulated test.'
  ]],
  ['GazaRecoveryRoom','GAZA_RECOVERY_ROOM',[
    'Shared device planning only. Sign out when done. No site coordinates.',
    'An offline learner can continue using a local copy of the activity.',
    'Practice portfolio recovered with no identifying locations.',
    'Withdrew sharing and kept the activity private.','OK'
  ]],
  ['GrahamPolarTwin','GRAHAM_POLAR',[
    'A remote education twin with a host outside Antarctica. Simulation only, not a WAIKE station.',
    'A low-bandwidth climate packet uses fictional readings.',
    'A simulated NTN satellite link worksheet records an assumed delay.',
    'The map shows a simulation ≠ field validation. Only twin ops are represented.',
    'Private portfolio of assumptions, climate packet and simulated NTN exercise.'
  ]],
  ['GuyanaClimateGis','GUYANA_CLIMATE',[
    'A synthetic flood planning scenario includes uncertainty in the rainfall rate.',
    'A fictional offline drainage map shows the river with no personal identifiers.',
    'A logistics worksheet compares routes with different electricity costs.',
    'The public dashboard is a schematic planning twin only, not live civic operations.',
    'A private portfolio keeps the synthetic map and fictional cost estimate.','OK'
  ]]
];
for(const [name,prefix,answers] of journeys) {
  test(name+' replays valid work across every step boundary',()=>{
    const {store}=setup();
    const steps=campus[prefix+'_STEPS'];
    assert.equal(answers.length,steps.length);
    const gary=name==='GaryPilot';
    const restore=(owner='student')=>openJourney(owner,name,campus['create'+name+'Journey'],
      gary?campus.playGaryPilotStep:campus['advance'+name+'Journey'],gary?campus.resumeGaryPilotJourney:null,store);
    for(const [i,{id}] of steps.entries()) {
      if(id==='resume_and_home') {
        assert.equal(restore().record(id,'OK').ok,false);
        assert.ok(restore().record('@resume').ok);
        assert.equal(restore().current().resumed,true);
      }
      const result=restore().record(id,answers[i]);
      assert.ok(result.ok,id+' '+result.reason);
      assert.deepEqual(restore().current().completed_step_ids,steps.slice(0,i+1).map(step=>step.id));
    }
    assert.deepEqual(restore('someone else').current().completed_step_ids,[]);
    assert.equal(restore().reset(),'');
    assert.deepEqual(restore().current().completed_step_ids,[]);
  });
}
