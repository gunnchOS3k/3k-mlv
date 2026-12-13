#!/usr/bin/env node
/** Disposable software accounts and evaluator data; no human marks/acceptance. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFileSync,writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const cfg=JSON.parse(readFileSync(process.env.MLV_INTEGRATION_CONFIG,'utf8'));
const out=process.env.MLV_WAIKE_EVIDENCE_DIR,hub='http://127.0.0.1:3941';
if(!out)throw Error('An isolated MLV evidence directory is required');
const report={source:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),workingTreeAtRun:execFileSync('git',['diff','--name-only'],{encoding:'utf8'}).trim().split('\n'),actualLocalRuntime:true,hostedPreview:false,publicLiveAccepted:false,physicalDevice:false,mlvWorldIdentity:'existing explicitly labeled local test identity',waikeIdentity:'real Hub password authentication and disposable users',softwareEvaluatorRecordsOnly:true,inputAutomation:'existing MLV native value setter + bubbling input/change; no React/auth/progress state injection',runs:[],api:[]};
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
// Reuse the existing Cursor MLV browser harness's input/change helper. This
// edits normal controls; it does not inject React, auth or learning state.
async function fillDraft(locator,text){
 await locator.fill(text);
 await locator.evaluate((el,value)=>{
  const prototype=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype,'value').set.call(el,value);
  el.dispatchEvent(new Event('input',{bubbles:true}));
  el.dispatchEvent(new Event('change',{bubbles:true}));
 },text);
}
let commandId=0;
async function runtime(command){const id=++commandId;await new Promise((resolve,reject)=>{const fn=message=>{if(message.id!==id)return;process.off('message',fn);message.ok?resolve():reject(Error(message.error));};process.on('message',fn);process.send({id,command});});}
async function call(method,path,token,body){const response=await fetch(hub+'/api/v1'+path,{method,headers:{...(token?{authorization:`Bearer ${token}`} : {}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:response.status,body:await response.json()};}
async function login(name){const result=await call('POST','/auth/login',null,{username:name,password:name==='local-admin'?cfg.adminPassword:cfg.password,site_id:cfg.site});assert.equal(result.status,200);return result.body.token;}
function packet(assignment,card){const code=`import json,sys\nfrom waike_course_ready.batch009 import refurb_evidence as c\nfrom app.modules.refurb_assessment import CASE_LABS\na,card=json.load(sys.stdin)\nraw=json.dumps(c.reference_fixture(CASE_LABS[a]))\nprint(raw.replace(c.FIXTURE_CASE.case_id,card['case_id']).replace(c.FIXTURE_CASE.learner_id,card['learner_id']))`;
 return JSON.parse(execFileSync(process.env.MLV_WAIKE_PYTHON,['-B','-c',code],{env:process.env,input:JSON.stringify([assignment,card]),encoding:'utf8'}));}
for(const mobile of [false,true]){
 const mode=mobile?'touch':'desktop',name=mobile?'learner-mobile':'learner';
 const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
 const page=await context.newPage(),run={mode,steps:[],errors:[]};report.runs.push(run);page.on('pageerror',error=>run.errors.push(String(error)));
 const hubRequestFailures=[];
 page.on('requestfailed',request=>{
  const url=new URL(request.url());
  if(url.origin===hub)hubRequestFailures.push({path:url.pathname,method:request.method(),error:request.failure()?.errorText});
 });
 const panel=()=>page.getByRole('region',{name:'Connected My WAIKE',exact:true});
 const activate=locator=>mobile?locator.tap():locator.click();
 const mark=(name,detail={})=>{run.steps.push({name,...detail});console.log(mode+': '+name);};
 const allowLeave=async action=>{page.once('dialog',dialog=>dialog.accept());await action();};
 const signIn=async username=>{await panel().getByLabel('School site',{exact:true}).fill(cfg.site);await panel().getByLabel('WAIKE username',{exact:true}).fill(username);await panel().getByLabel('WAIKE password',{exact:true}).fill(cfg.password);await activate(panel().getByRole('button',{name:'Sign in to WAIKE',exact:true}));await panel().getByRole('button',{name:'Start or resume learning',exact:true}).waitFor();await activate(panel().getByRole('button',{name:'Start or resume learning',exact:true}));await panel().getByRole('heading',{name:'Lessons',exact:true}).waitFor();};
 try{
  await page.goto('http://127.0.0.1:3943/');await activate(page.getByRole('button',{name:'Enter local test identity',exact:true}));
  await activate(page.getByRole('button',{name:'Go to Home',exact:true}));await page.locator('[data-scene-id="home-yard"]').waitFor();mark('Home uses preserved world entry');
  await activate(page.getByRole('button',{name:'Go to Campus',exact:true}));await page.locator('[data-scene-id="transit"]').waitFor();
  await activate(page.getByRole('button',{name:'Open WAIKE console',exact:true}));await panel().getByRole('form',{name:'School WAIKE sign in'}).waitFor();mark('Campus→My WAIKE requires school authentication');
  await signIn(name);assert.equal(await panel().getByRole('button',{name:'Instructor review',exact:true}).count(),0);assert.equal(await panel().getByLabel('Your enrolled or assigned course').locator('option').count(),1);mark('Real learner login exposes only enrolled course');
  const ownToken=await login(name);
  const catalogResponse=await fetch('http://127.0.0.1:3942/api/v1/mlv/waike/content?'+new URLSearchParams({section_id:cfg.section,kind:'catalog'}),{headers:{authorization:`Bearer ${ownToken}`}});assert.equal(catalogResponse.status,200);const catalog=await catalogResponse.json();assert.equal(catalog.lessons.length,10);assert.equal(catalog.labs.length,10);assert.equal(catalog.assignments.length,10);assert.equal(catalog.source_commit,cfg.curriculumCommit);
  await activate(panel().getByRole('button',{name:catalog.lessons[0].title,exact:true}));await panel().getByLabel('WAIKE lesson or lab',{exact:true}).waitFor();
  const reading=panel().getByLabel('WAIKE lesson or lab',{exact:true});assert.ok((await reading.innerText()).length>300);await reading.evaluate(el=>{el.scrollTop=150;});
  await activate(panel().getByRole('button',{name:'Save reading position',exact:true}));await panel().getByRole('status').filter({hasText:'school Hub receipt confirmed'}).waitFor();
  const saved=await call('GET',`/sync/pull?section_id=${cfg.section}&since_revision=0`,ownToken);assert.equal(saved.status,200);assert.ok(saved.body.lesson_progress.some(row=>row.lesson_id===catalog.lessons[0].id&&row.scroll_offset>0));mark('Actual source lesson and durable Hub bookmark',{lessons:10,labs:10,assignments:10});
  // Delay a real lab request until the learner has opened an assignment.
  // Never fulfill the request with fixture content.
  const previousReading = await reading.innerText();
  const lab = catalog.labs[0];
  const labRequest = url => url.pathname === '/api/v1/mlv/waike/content'
    && url.searchParams.get('kind') === 'lab' && url.searchParams.get('id') === lab.id;
  let releaseLab;
  const paused = new Promise(resolve => { releaseLab = resolve; });
  const delay = async route => { await paused; await route.continue(); };
  await page.route(labRequest, delay, {times: 1});
  const assignments = panel().getByRole('button',{name:'Assignments',exact:true});
  const choice = panel().getByLabel('Available assignment');
  const draftField = panel().getByLabel('Your case response (JSON)',{exact:true});
  try {
    await Promise.all([
      page.waitForRequest(request => labRequest(new URL(request.url()))),
      activate(panel().getByRole('button',{name:lab.title,exact:true})),
    ]);
    await activate(assignments);
    await choice.selectOption('ISH-4505');
    await draftField.waitFor();
  } finally { releaseLab(); }
  await panel().getByRole('status').filter({hasText:'Opened ' + lab.title}).waitFor();
  assert.equal(await choice.inputValue(),'ISH-4505');
  assert.ok(await draftField.isVisible());
  await activate(panel().getByRole('button',{name:'Lessons and labs',exact:true}));
  await reading.waitFor();
  assert.ok((await reading.innerText()).length>200);
  assert.notEqual(await reading.innerText(), previousReading);
  mark('Late lab response preserves the assignment and returns to actual lab content');
  await activate(assignments);
  await choice.selectOption('ISH-4505');
  await draftField.waitFor();
  const card=await call('GET',`/assignments/ISH-4505/refurb-case?section_id=${cfg.section}`,ownToken);assert.equal(card.status,200);const responseText=JSON.stringify(packet('ISH-4505',card.body));
  const responseInput=panel().getByLabel('Your case response (JSON)',{exact:true});
  await fillDraft(responseInput,responseText);
  await panel().getByRole('status').filter({hasText:'Unsaved changes.'}).waitFor();
  assert.equal(await panel().getByLabel('Your case response (JSON)',{exact:true}).inputValue(),responseText);
  page.once('dialog',dialog=>dialog.dismiss());await activate(panel().getByRole('button',{name:'Lessons and labs',exact:true}));assert.equal(await panel().getByLabel('Your case response (JSON)',{exact:true}).inputValue(),responseText);
  page.once('dialog',dialog=>dialog.dismiss());await activate(page.getByRole('button',{name:'Go to Home',exact:true}));assert.equal(await panel().getByLabel('Your case response (JSON)',{exact:true}).inputValue(),responseText);mark('Unsaved draft survives cancelled internal and world navigation');
  await activate(panel().getByRole('button',{name:'Save draft',exact:true}));await panel().getByText(/Saved draft revision/).waitFor();
  await allowLeave(()=>activate(page.getByRole('button',{name:'Go to Home',exact:true})));await page.locator('[data-scene-id="home-yard"]').waitFor();await activate(page.getByRole('button',{name:'Go to Gallery',exact:true}));await page.locator('[data-scene-id="gallery-lobby"]').waitFor();assert.equal(await page.getByText(card.body.case_id,{exact:true}).count(),0);mark('Private learner work absent from Home and Gallery');
  await activate(page.getByRole('button',{name:'Go to Campus',exact:true}));await page.locator('[data-scene-id="transit"]').waitFor();await activate(page.getByRole('button',{name:'Open WAIKE console',exact:true}));await signIn(name);
  await activate(panel().getByRole('button',{name:'Assignments',exact:true}));await panel().getByLabel('Available assignment',{exact:true}).selectOption('ISH-4505');await panel().getByLabel('Your case response (JSON)',{exact:true}).waitFor();assert.equal(await panel().getByLabel('Your case response (JSON)',{exact:true}).inputValue(),responseText);mark('Leave/return reauth restores real draft and issued case');
  await runtime('stop-hub');await activate(panel().getByRole('button',{name:'Save draft',exact:true}));await panel().getByRole('alert').first().waitFor();assert.equal(await panel().getByLabel('Your case response (JSON)',{exact:true}).inputValue(),responseText);
  await activate(panel().getByRole('button',{name:'Retry connection',exact:true}));await panel().getByRole('alert').first().waitFor();await runtime('start-hub');await activate(panel().getByRole('button',{name:'Retry connection',exact:true}));await activate(panel().getByRole('button',{name:'Save draft',exact:true}));await panel().getByText(/Saved draft revision/).waitFor();mark('Real Hub outage/restart preserves edit and recovers');
  await activate(panel().getByRole('button',{name:'Submit for review',exact:true}));const receipt=panel().getByTestId('receipt-card');await receipt.waitFor();assert.match(await receipt.innerText(),/Receipt /);const history=await call('GET','/assignments/ISH-4505/history',ownToken);assert.equal(history.status,200);const sid=history.body[0].submission_id;mark('Canonical WAIKE submit persists receipt',{submissionId:sid});
  await allowLeave(()=>activate(panel().getByRole('button',{name:'Sign out of WAIKE',exact:true})));
  await signIn('teacher');
  await activate(panel().getByRole('button',{name:'Instructor review',exact:true}));
  const assignment=panel().getByLabel('Assignment to review',{exact:true});
  const readResponse=(path)=>page.waitForResponse(response=>response.request().method()==='GET'&&new URL(response.url()).pathname===path,{timeout:12000});
  const [details,queueResponse]=await Promise.all([
   readResponse('/api/v1/assignments/ISH-4505'),
   readResponse('/api/v1/instructor/assignments/ISH-4505/queue'),
   assignment.selectOption('ISH-4505'),
  ]);
  assert.equal(await assignment.inputValue(),'ISH-4505');
  assert.equal(details.status(),200);
  assert.equal(queueResponse.status(),200);
  const rows=await queueResponse.json();
  assert.ok(rows.some(row=>row.submission_id===sid&&row.learner_id===cfg.users[name]),'Assigned instructor queue contains the learner submission');
  await activate(panel().getByTestId('queue-list').getByRole('button').filter({hasText:cfg.users[name]}).first());
  await panel().getByTestId('grade-panel').getByRole('heading',{name:new RegExp(sid)}).waitFor();
  for(const input of await panel().getByTestId('criterion-scores').locator('input[type="number"]').all()){await fillDraft(input,'0');}
  for(const observation of await panel().getByTestId('criterion-scores').locator('textarea').all()){await fillDraft(observation,'Software integration fixture only; no human performance observed.');}
  await fillDraft(panel().getByLabel('Feedback',{exact:true}),'Disposable software review feedback. No real learner mark or competency acceptance.');await panel().getByRole('checkbox').check();await activate(panel().getByRole('button',{name:'Return grade',exact:true}));await panel().getByTestId('instructor-status').waitFor();mark('Authorized instructor uses preserved criteria/observations/feedback UI',{softwareFixtureScoreOnly:true});
  await activate(panel().getByRole('button',{name:'Sign out of WAIKE',exact:true}));await signIn(name);await activate(panel().getByRole('button',{name:'Assignments',exact:true}));await panel().getByLabel('Available assignment',{exact:true}).selectOption('ISH-4505');await activate(panel().getByRole('button',{name:/^Attempt 1 ·/}));await panel().getByTestId('receipt-card').getByText(/Disposable software review feedback/).waitFor();mark('Learner reads own returned feedback and receipt');
  // Interrupt only learner A's bookmark write, keeping the real Hub alive for account B.
  const bookmarkable=catalog.lessons.slice(1).filter(lesson=>!lesson.no_ai_required||!lesson.assignment_id);
  const retryLesson=bookmarkable[mobile?1:0];
  assert.ok(retryLesson,'Each journey requires a distinct ordinary lesson that permits bookmarks');
  const openRetryLesson=async()=>{
   await activate(panel().getByRole('button',{name:retryLesson.title,exact:true}));
   await panel().getByRole('button',{name:'Save reading position',exact:true}).waitFor();
  };
  const mutationUrl=hub+'/api/v1/sync/mutations';
  const saveBookmark=()=>activate(panel().getByRole('button',{name:'Save reading position',exact:true}));
  const bookmarkConfirmed=()=>panel().getByRole('status').filter({hasText:'school Hub receipt confirmed'}).waitFor();
  const isBookmarkWrite=request=>request.url()===mutationUrl&&request.method()==='POST';
  async function interruptBookmark() {
   let mutation;
   const intercept=async route=>{
    const request=route.request();
    if(!isBookmarkWrite(request))return route.continue();
    mutation=request.postDataJSON();
    await route.abort();
   };
   await page.route(mutationUrl,intercept);
   try{
    await saveBookmark();
    await panel().getByRole('alert').filter({hasText:'Bookmark not confirmed.'}).waitFor();
   }finally{await page.unroute(mutationUrl,intercept);}
   assert.ok(mutation?.client_mutation_id&&mutation.lease_id,'Interrupted work retains its mutation identity and lease');
   return mutation;
  }
  await activate(panel().getByRole('button',{name:'Lessons and labs',exact:true}));
  await openRetryLesson();
  const rejectedFirstDelivery=await interruptBookmark();
  const retryWrite=page.waitForRequest(isBookmarkWrite);
  await saveBookmark();
  const retryPayload=(await retryWrite).postDataJSON();
  assert.deepEqual(retryPayload,rejectedFirstDelivery);
  await bookmarkConfirmed();
  const retriedReceipt=await call('GET','/sync/receipts/'+retryPayload.client_mutation_id,ownToken);
  assert.equal(retriedReceipt.status,200);
  assert.equal(retriedReceipt.body.actor_id,cfg.users[name]);
  mark('Original learner retries with the same mutation and lease and gets a real Hub receipt');
  const interruptedBookmark=await interruptBookmark();
  const interruptedId=interruptedBookmark.client_mutation_id;

  // Reuse this exact tab, browser identity and device with a different enrolled learner.
  await activate(panel().getByRole('button',{name:'Sign out of WAIKE',exact:true}));
  await signIn('peer');
  assert.equal(await panel().getByRole('alert').filter({hasText:'Bookmark not confirmed.'}).count(),0);
  await openRetryLesson();
  const peerWrite=page.waitForRequest(isBookmarkWrite);
  await activate(panel().getByRole('button',{name:'Save reading position',exact:true}));
  const peerBookmark=(await peerWrite).postDataJSON();
  const peerId=peerBookmark?.client_mutation_id;
  await panel().getByRole('status').filter({hasText:'school Hub receipt confirmed'}).waitFor();
  assert.ok(peerId);
  assert.notEqual(peerId,interruptedId,'Peer must submit its own mutation rather than the interrupted one');
  for(const field of ['device_id','site_id','section_id','entity_id']){
   assert.ok(interruptedBookmark[field]);
   assert.equal(peerBookmark[field],interruptedBookmark[field],`Both learners must use the same ${field}`);
  }
  assert.equal((await call('GET',`/sync/receipts/${interruptedId}`,ownToken)).status,404);
  const peerToken=await login('peer');
  const peerReceipt=await call('GET',`/sync/receipts/${peerId}`,peerToken);
  assert.equal(peerReceipt.status,200);
  assert.equal(peerReceipt.body.actor_id,cfg.users.peer);

  await activate(panel().getByRole('button',{name:'Assignments',exact:true}));
  await panel().getByLabel('Available assignment',{exact:true}).selectOption('ISH-4505');
  const peerInput=panel().getByLabel('Your case response (JSON)',{exact:true});
  await peerInput.waitFor();
  const peerResponse=JSON.parse(await peerInput.inputValue());
  assert.notEqual(peerResponse.case_id,card.body.case_id);
  assert.notEqual(peerResponse.learner_id,card.body.learner_id);
  assert.ok(Object.values(peerResponse.classified).every(decision=>decision===''));
  assert.equal(await panel().getByText('No submitted attempts returned by the Hub.',{exact:true}).count(),1);
  assert.equal(await panel().getByTestId('receipt-card').count(),0);
  assert.equal(await panel().getByText(/Disposable software review feedback/).count(),0);

  await activate(panel().getByRole('button',{name:'Sign out of WAIKE',exact:true}));
  await signIn(name);
  await activate(panel().getByRole('button',{name:'Assignments',exact:true}));
  await panel().getByLabel('Available assignment',{exact:true}).selectOption('ISH-4505');
  await activate(panel().getByRole('button',{name:/^Attempt 1 ·/}));
  await panel().getByTestId('receipt-card').getByText(/Disposable software review feedback/).waitFor();
  mark('Same browser isolates interrupted bookmarks and private assignment records across enrolled accounts',
   {interruptedMutationId:interruptedId,peerMutationId:peerId});

  const noAi=catalog.labs.find(item=>item.week===9);const direct=await fetch('http://127.0.0.1:3942/api/v1/mlv/waike/content?'+new URLSearchParams({section_id:cfg.section,kind:'lab',id:noAi.id}),{headers:{authorization:`Bearer ${ownToken}`}});assert.equal(direct.status,200);assert.equal((await direct.json()).assessment_policy_checked,true);
  for(const context of [{},{assessment_id:'ISH-4505'}]){const ai=await call('POST','/ai/learner/assist',ownToken,{section_id:cfg.section,query:'Software boundary probe',capability:'hint',...context});assert.equal(ai.status,403);assert.equal(ai.body.detail,'NO_AI_ASSESSMENT_SESSION_ACTIVE');}mark('Direct source NO_AI lab activates authoritative Hub hold across alternate context');
  await allowLeave(()=>page.reload());await panel().getByRole('form',{name:'School WAIKE sign in'}).waitFor();await signIn(name);assert.ok(await panel().getByText('Saved reading positions:',{exact:false}).count());mark('Page reload reauth restores persisted reading positions');
  await page.screenshot({path:`${out}/${mode}-course-return.png`});
  await activate(panel().getByRole('button',{name:catalog.lessons[0].title,exact:true}));
  const adminToken=await login('local-admin');
  assert.equal((await call('POST',`/admin/enrollments/${cfg.enrollments[name].enrollment_id}/deactivate`,adminToken,{})).status,200);
  await activate(panel().getByRole('button',{name:'Save reading position',exact:true}));
  await panel().getByRole('alert').filter({hasText:'Course access ended'}).waitFor();
  assert.equal(await panel().getByLabel('WAIKE lesson or lab',{exact:true}).count(),0);
  assert.equal(await panel().getByLabel('Available assignment',{exact:true}).count(),0);
  mark('Revocation during sync clears private course DOM');
  assert.deepEqual(run.errors,[]);run.result='PASS';
  report.api.push({mode,ownSubmission:sid});
 }catch(error){run.result='FAIL';run.failure=error.stack||String(error);run.hubRequestFailures=hubRequestFailures;const review=panel().getByTestId('instructor-queue');if(await review.count()){run.reviewDiagnostic={selection:await review.getByLabel('Assignment to review').inputValue(),alerts:await review.getByRole('alert').allTextContents(),rows:await review.getByTestId('queue-list').getByRole('button').allTextContents()};}await page.screenshot({path:`${out}/${mode}-failure.png`}).catch(()=>{});}
 finally{await context.close();writeFileSync(out+'/browser-journeys.json',JSON.stringify(report,null,2)+'\n');}
}
try{
 const learner=await login('learner'),peer=await login('peer'),stranger=await login('stranger'),teacher=await login('teacher'),other=await login('other-teacher'),admin=await login('local-admin');
 const content=(token,section=cfg.section)=>fetch('http://127.0.0.1:3942/api/v1/mlv/waike/content?'+new URLSearchParams({section_id:section,kind:'catalog'}),{headers:{authorization:`Bearer ${token}`}});
 assert.equal((await content(stranger)).status,403);assert.equal((await content(other)).status,403);assert.equal((await content(teacher,cfg.privateSection)).status,403);
 const sid=report.api.find(item=>item.ownSubmission)?.ownSubmission;
 assert.ok(sid,'Real submission required for cross-learner privacy evidence');
 if(sid){assert.equal((await call('GET',`/submissions/${sid}`,peer)).status,403);assert.equal((await call('GET',`/submissions/${sid}`,other)).status,403);}
 const peerDraft=await call('GET',`/assignments/ISH-4505/draft?section_id=${cfg.section}`,peer);assert.equal(peerDraft.status,200);assert.ok(!peerDraft.body.text_response);
 const peerEnrollment=cfg.enrollments.peer.enrollment_id;assert.equal((await call('POST',`/admin/enrollments/${peerEnrollment}/deactivate`,admin,{})).status,200);assert.equal((await content(peer)).status,403);
 report.boundaries={result:'PASS',foreignSectionDenied:true,unassignedInstructorDenied:true,peerSubmissionDenied:true,peerDraftEmpty:true,revocationCheckedOnNextRequest:true};
}catch(error){report.boundaries={result:'FAIL',failure:String(error)};}
await browser.close();writeFileSync(out+'/browser-journeys.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
process.exitCode=report.runs.every(run=>run.result==='PASS')&&report.boundaries?.result==='PASS'?0:1;
